from __future__ import annotations

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, select
from sqlalchemy.exc import OperationalError

from app.core.config import Settings
from app.core.domain import generate_hosted_zone_nameservers
from app.core.security import hash_password
from app.db.models import DnsRecord, HostedZone, User
from app.repositories.hosted_zone_repository import HostedZoneRepository


def _login_user(client: TestClient, *, email: str, password: str) -> None:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200


def _create_second_user(client: TestClient, *, email: str, password: str) -> User:
    with client.app.state.session_factory() as db:
        user = User(
            email=email,
            full_name="Second Owner",
            password_hash=hash_password(password, iterations=100_000),
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return user


def test_hosted_zones_endpoints_require_authentication(client: TestClient) -> None:
    assert client.get("/api/v1/hosted-zones").status_code == 401
    assert (
        client.post("/api/v1/hosted-zones", json={"name": "unauth.example.com"}).status_code == 401
    )
    assert client.get("/api/v1/hosted-zones/Z0000000000000001").status_code == 401
    assert (
        client.patch(
            "/api/v1/hosted-zones/Z0000000000000001",
            json={"comment": "nope"},
        ).status_code
        == 401
    )
    assert client.delete("/api/v1/hosted-zones/Z0000000000000001").status_code == 401


def test_hosted_zone_crud_lifecycle_and_record_preservation(
    client: TestClient,
    test_settings: Settings,
) -> None:
    _login_user(
        client,
        email=test_settings.demo_user_email,
        password=test_settings.demo_user_password,
    )

    # Create zone with mixed case and trailing dot -> normalized, 0 default records.
    create_resp = client.post(
        "/api/v1/hosted-zones",
        json={
            "name": "Example.COM.",
            "zone_type": "public",
            "comment": "  Primary production zone  ",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    zone_id = created["id"]
    assert zone_id.startswith("Z")
    assert created["name"] == "example.com"
    assert created["zone_type"] == "public"
    assert created["comment"] == "Primary production zone"
    assert created["record_count"] == 0
    assert created["created_at"].endswith("Z") or created["created_at"].endswith("+00:00")

    # Add two DNS records directly in SQLite to verify record_count, PATCH safety, and cascade.
    with client.app.state.session_factory() as db:
        db.add_all(
            [
                DnsRecord(
                    hosted_zone_id=zone_id,
                    name="api.example.com",
                    record_type="A",
                    ttl=300,
                    values_json=json.dumps(["203.0.113.10"]),
                ),
                DnsRecord(
                    hosted_zone_id=zone_id,
                    name="www.example.com",
                    record_type="CNAME",
                    ttl=600,
                    values_json=json.dumps(["api.example.com"]),
                ),
            ]
        )
        db.commit()

    # Detail endpoint returns accurate derived record_count.
    get_resp = client.get(f"/api/v1/hosted-zones/{zone_id}")
    assert get_resp.status_code == 200
    assert get_resp.json()["record_count"] == 2

    # PATCH updates editable metadata without modifying zone name, ID, or child DNS records.
    patch_resp = client.patch(
        f"/api/v1/hosted-zones/{zone_id}",
        json={"zone_type": "private", "comment": "Internal VPC zone"},
    )
    assert patch_resp.status_code == 200
    updated = patch_resp.json()
    assert updated["id"] == zone_id
    assert updated["name"] == "example.com"
    assert updated["zone_type"] == "private"
    assert updated["comment"] == "Internal VPC zone"
    assert updated["record_count"] == 2

    with client.app.state.session_factory() as db:
        records = db.scalars(select(DnsRecord).where(DnsRecord.hosted_zone_id == zone_id)).all()
        assert len(records) == 2
        assert {r.name for r in records} == {"api.example.com", "www.example.com"}

    # DELETE returns 204 and cascades deletion to child DNS records.
    del_resp = client.delete(f"/api/v1/hosted-zones/{zone_id}")
    assert del_resp.status_code == 204
    assert del_resp.text == ""

    assert client.get(f"/api/v1/hosted-zones/{zone_id}").status_code == 404
    with client.app.state.session_factory() as db:
        assert db.get(HostedZone, zone_id) is None
        assert db.scalars(select(DnsRecord).where(DnsRecord.hosted_zone_id == zone_id)).all() == []


def test_hosted_zone_cross_user_isolation_and_idor_protection(
    client: TestClient,
    test_settings: Settings,
) -> None:
    _create_second_user(client, email="other@route53.local", password="OtherPassword!123")

    # User A creates shared.example.com
    _login_user(
        client,
        email=test_settings.demo_user_email,
        password=test_settings.demo_user_password,
    )
    zone_a_resp = client.post(
        "/api/v1/hosted-zones",
        json={"name": "shared.example.com", "comment": "Owner A zone"},
    )
    assert zone_a_resp.status_code == 201
    zone_a_id = zone_a_resp.json()["id"]

    # Switch to User B
    _login_user(client, email="other@route53.local", password="OtherPassword!123")

    # User B can independently create a zone with the same domain name.
    zone_b_resp = client.post(
        "/api/v1/hosted-zones",
        json={"name": "SHARED.EXAMPLE.COM.", "comment": "Owner B zone"},
    )
    assert zone_b_resp.status_code == 201
    zone_b_id = zone_b_resp.json()["id"]
    assert zone_b_id != zone_a_id

    # User B list only shows User B's zone.
    list_b = client.get("/api/v1/hosted-zones")
    assert list_b.status_code == 200
    assert list_b.json()["total"] == 1
    assert [z["id"] for z in list_b.json()["items"]] == [zone_b_id]

    # User B cannot read, update, or delete User A's zone (404 prevents IDOR & existence leakage).
    assert client.get(f"/api/v1/hosted-zones/{zone_a_id}").status_code == 404
    assert (
        client.patch(
            f"/api/v1/hosted-zones/{zone_a_id}",
            json={"comment": "Hijacked"},
        ).status_code
        == 404
    )
    assert client.delete(f"/api/v1/hosted-zones/{zone_a_id}").status_code == 404

    # Verify User A's zone is completely untouched.
    _login_user(
        client,
        email=test_settings.demo_user_email,
        password=test_settings.demo_user_password,
    )
    verify_a = client.get(f"/api/v1/hosted-zones/{zone_a_id}")
    assert verify_a.status_code == 200
    assert verify_a.json()["comment"] == "Owner A zone"


def test_duplicate_zone_and_validation_errors(
    client: TestClient,
    test_settings: Settings,
) -> None:
    _login_user(
        client,
        email=test_settings.demo_user_email,
        password=test_settings.demo_user_password,
    )

    first = client.post("/api/v1/hosted-zones", json={"name": "dup.example.com"})
    assert first.status_code == 201
    zone_id = first.json()["id"]

    # Same owner duplicate (different case + trailing dot) -> 409 Conflict.
    dup = client.post("/api/v1/hosted-zones", json={"name": "DUP.EXAMPLE.COM."})
    assert dup.status_code == 409
    assert dup.json()["code"] == "HOSTED_ZONE_ALREADY_EXISTS"

    # Invalid domain names -> 422.
    for bad_name in ("example.com...", "bad domain.com", "*.example.com", "localhost", ""):
        resp = client.post("/api/v1/hosted-zones", json={"name": bad_name})
        assert resp.status_code == 422
        assert resp.json()["code"] == "VALIDATION_ERROR"

    # Extra/immutable fields on POST and PATCH -> 422.
    mass_assign = client.post(
        "/api/v1/hosted-zones",
        json={"name": "extra.example.com", "owner_id": "forged-owner"},
    )
    assert mass_assign.status_code == 422

    rename_attempt = client.patch(
        f"/api/v1/hosted-zones/{zone_id}",
        json={"name": "renamed.example.com"},
    )
    assert rename_attempt.status_code == 422

    owner_change_attempt = client.patch(
        f"/api/v1/hosted-zones/{zone_id}",
        json={"owner_id": "other-owner"},
    )
    assert owner_change_attempt.status_code == 422

    empty_patch = client.patch(f"/api/v1/hosted-zones/{zone_id}", json={})
    assert empty_patch.status_code == 422


def test_search_filter_sort_pagination_and_no_n_plus_one(
    client: TestClient,
    test_settings: Settings,
) -> None:
    _login_user(
        client,
        email=test_settings.demo_user_email,
        password=test_settings.demo_user_password,
    )

    zones_to_create = [
        {"name": "alpha.example.com", "zone_type": "public", "comment": "100% live"},
        {"name": "beta.example.com", "zone_type": "private", "comment": "internal_vpc"},
        {"name": "gamma.example.com", "zone_type": "public", "comment": "staging"},
        {"name": "delta.example.com", "zone_type": "private", "comment": "analytics"},
    ]
    created_ids: dict[str, str] = {}
    for payload in zones_to_create:
        resp = client.post("/api/v1/hosted-zones", json=payload)
        assert resp.status_code == 201
        created_ids[payload["name"]] = resp.json()["id"]

    # Attach varying record counts to verify sorting by record_count and no N+1.
    with client.app.state.session_factory() as db:
        db.add_all(
            [
                DnsRecord(
                    hosted_zone_id=created_ids["beta.example.com"],
                    name="a.beta.example.com",
                    record_type="A",
                    ttl=300,
                    values_json=json.dumps(["10.0.0.1"]),
                ),
                DnsRecord(
                    hosted_zone_id=created_ids["beta.example.com"],
                    name="b.beta.example.com",
                    record_type="A",
                    ttl=300,
                    values_json=json.dumps(["10.0.0.2"]),
                ),
                DnsRecord(
                    hosted_zone_id=created_ids["gamma.example.com"],
                    name="a.gamma.example.com",
                    record_type="A",
                    ttl=300,
                    values_json=json.dumps(["203.0.113.1"]),
                ),
            ]
        )
        db.commit()

    # Trace SQL queries on list to confirm no N+1 queries (session lookup + count + joined list).
    executed_sql: list[str] = []
    engine = client.app.state.engine

    def trace_sql(
        _conn: Any,
        _cursor: Any,
        statement: str,
        _params: Any,
        _ctx: Any,
        _execmany: bool,
    ) -> None:
        executed_sql.append(statement.strip().upper())

    event.listen(engine, "before_cursor_execute", trace_sql)
    try:
        list_resp = client.get(
            "/api/v1/hosted-zones",
            params={"sort_by": "record_count", "sort_order": "desc", "page": 1, "page_size": 10},
        )
    finally:
        event.remove(engine, "before_cursor_execute", trace_sql)

    assert list_resp.status_code == 200
    body = list_resp.json()
    assert body["total"] == 4
    assert body["total_pages"] == 1
    assert [item["name"] for item in body["items"][:2]] == [
        "beta.example.com",
        "gamma.example.com",
    ]
    assert [item["record_count"] for item in body["items"][:2]] == [2, 1]
    # Auth session lookup (1) + COUNT(*) (1) + LEFT OUTER JOIN list (1) = 3 SELECTs total.
    assert len(executed_sql) == 3

    # Pagination + name ascending sort.
    page1 = client.get(
        "/api/v1/hosted-zones",
        params={"sort_by": "name", "sort_order": "asc", "page": 1, "page_size": 2},
    )
    page2 = client.get(
        "/api/v1/hosted-zones",
        params={"sort_by": "name", "sort_order": "asc", "page": 2, "page_size": 2},
    )
    page3 = client.get(
        "/api/v1/hosted-zones",
        params={"sort_by": "name", "sort_order": "asc", "page": 3, "page_size": 2},
    )
    assert [z["name"] for z in page1.json()["items"]] == ["alpha.example.com", "beta.example.com"]
    assert [z["name"] for z in page2.json()["items"]] == ["delta.example.com", "gamma.example.com"]
    assert page1.json()["total_pages"] == 2
    assert page3.json()["items"] == []
    assert page3.json()["total"] == 4

    # Filter by zone_type.
    private_only = client.get("/api/v1/hosted-zones", params={"zone_type": "private"})
    assert private_only.status_code == 200
    assert private_only.json()["total"] == 2
    assert all(z["zone_type"] == "private" for z in private_only.json()["items"])

    # Search with LIKE special characters ('%' and '_') must match literally, not as wildcards.
    percent_search = client.get("/api/v1/hosted-zones", params={"search": "100%"})
    assert percent_search.status_code == 200
    assert [z["name"] for z in percent_search.json()["items"]] == ["alpha.example.com"]

    underscore_search = client.get("/api/v1/hosted-zones", params={"search": "internal_vpc"})
    assert underscore_search.status_code == 200
    assert [z["name"] for z in underscore_search.json()["items"]] == ["beta.example.com"]

    # Search by zone ID.
    id_search = client.get(
        "/api/v1/hosted-zones",
        params={"search": created_ids["delta.example.com"]},
    )
    assert id_search.status_code == 200
    assert [z["name"] for z in id_search.json()["items"]] == ["delta.example.com"]


@pytest.mark.parametrize(
    "params",
    [
        {"page": 0},
        {"page": -1},
        {"page_size": 0},
        {"page_size": 101},
        {"sort_by": "owner_id"},
        {"sort_by": "id; DROP TABLE hosted_zones"},
        {"sort_order": "random"},
        {"zone_type": "hybrid"},
    ],
)
def test_invalid_list_query_parameters_return_422(
    client: TestClient,
    test_settings: Settings,
    params: dict[str, Any],
) -> None:
    _login_user(
        client,
        email=test_settings.demo_user_email,
        password=test_settings.demo_user_password,
    )
    resp = client.get("/api/v1/hosted-zones", params=params)
    assert resp.status_code == 422
    assert resp.json()["code"] == "VALIDATION_ERROR"


def test_repository_rolls_back_cleanly_on_database_error(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    session_factory = client.app.state.session_factory
    with session_factory() as db:
        owner = db.scalar(select(User))
        assert owner is not None
        repo = HostedZoneRepository(db)

        rollback_called = {"value": False}
        real_rollback = db.rollback

        def tracked_rollback() -> None:
            rollback_called["value"] = True
            real_rollback()

        def failing_commit() -> None:
            raise OperationalError("INSERT", {}, Exception("simulated db lock"))

        monkeypatch.setattr(db, "rollback", tracked_rollback)
        monkeypatch.setattr(db, "commit", failing_commit)

        with pytest.raises(OperationalError):
            repo.create(
                owner_id=owner.id,
                name="rollback.example.com",
                zone_type="public",
                comment="should fail",
            )

        assert rollback_called["value"] is True
        assert db.scalars(select(HostedZone)).all() == []


def test_hosted_zone_assigns_deterministic_nameservers_separate_from_dns_records(
    client: TestClient,
    test_settings: Settings,
) -> None:
    _login_user(
        client,
        email=test_settings.demo_user_email,
        password=test_settings.demo_user_password,
    )

    create_resp = client.post(
        "/api/v1/hosted-zones",
        json={"name": "delegation.example.com", "zone_type": "public", "comment": "NS test"},
    )
    assert create_resp.status_code == 201
    zone = create_resp.json()
    zone_id = zone["id"]

    expected_ns = generate_hosted_zone_nameservers(zone_id)
    assert len(expected_ns) == 4
    assert expected_ns == generate_hosted_zone_nameservers(zone_id)
    assert [ns.split(".", 2)[2] for ns in expected_ns] == ["com", "net", "org", "co.uk"]
    assert zone["nameservers"] == expected_ns
    assert zone["record_count"] == 0

    # No NS/SOA rows are auto-created in dns_records
    records_resp = client.get(f"/api/v1/hosted-zones/{zone_id}/records")
    assert records_resp.status_code == 200
    assert records_resp.json()["items"] == []
    assert records_resp.json()["total"] == 0

    # Returned consistently in GET detail and GET list
    detail_resp = client.get(f"/api/v1/hosted-zones/{zone_id}")
    assert detail_resp.status_code == 200
    assert detail_resp.json()["nameservers"] == expected_ns

    list_resp = client.get("/api/v1/hosted-zones")
    assert list_resp.status_code == 200
    assert list_resp.json()["items"][0]["nameservers"] == expected_ns

    # Arbitrary editing of assigned authoritative nameservers is rejected (AWS Route 53 behavior)
    bad_patch = client.patch(
        f"/api/v1/hosted-zones/{zone_id}",
        json={"nameservers": ["ns1.custom.net"]},
    )
    assert bad_patch.status_code == 422

    # Editing zone metadata preserves assigned authoritative nameservers
    good_patch = client.patch(
        f"/api/v1/hosted-zones/{zone_id}",
        json={"comment": "Updated comment"},
    )
    assert good_patch.status_code == 200
    assert good_patch.json()["nameservers"] == expected_ns

    # Creating, editing, and deleting an editable NS record does not alter zone nameservers
    ns_create = client.post(
        f"/api/v1/hosted-zones/{zone_id}/records",
        json={
            "name": "sub.delegation.example.com",
            "record_type": "NS",
            "ttl": 172800,
            "values": ["ns1.sub-delegation.net", "ns2.sub-delegation.net"],
        },
    )
    assert ns_create.status_code == 201
    ns_record_id = ns_create.json()["id"]

    ns_edit = client.patch(
        f"/api/v1/hosted-zones/{zone_id}/records/{ns_record_id}",
        json={"values": ["ns1.sub-delegation.net", "ns3.sub-delegation.net"], "ttl": 3600},
    )
    assert ns_edit.status_code == 200

    detail_after_ns = client.get(f"/api/v1/hosted-zones/{zone_id}")
    assert detail_after_ns.status_code == 200
    assert detail_after_ns.json()["nameservers"] == expected_ns
    assert detail_after_ns.json()["record_count"] == 1

    ns_delete = client.delete(f"/api/v1/hosted-zones/{zone_id}/records/{ns_record_id}")
    assert ns_delete.status_code == 204

    detail_after_del = client.get(f"/api/v1/hosted-zones/{zone_id}")
    assert detail_after_del.status_code == 200
    assert detail_after_del.json()["nameservers"] == expected_ns
    assert detail_after_del.json()["record_count"] == 0
