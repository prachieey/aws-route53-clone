from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text, update
from sqlalchemy.exc import IntegrityError

from app.core.config import Settings
from app.core.security import hash_password
from app.db.database import create_db_engine
from app.db.migrations import SchemaMigrationError, migrate_sqlite_schema
from app.db.models import DnsRecord, HostedZone, User
from app.services.dns_record_service import DnsRecordService


def _login(client: TestClient, *, email: str, password: str) -> None:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200


def _create_zone(client: TestClient, name: str = "example.com") -> dict[str, Any]:
    resp = client.post(
        "/api/v1/hosted-zones",
        json={"name": name, "zone_type": "public", "comment": f"Zone for {name}"},
    )
    assert resp.status_code == 201
    return resp.json()


def _create_user(client: TestClient, *, email: str, password: str) -> User:
    with client.app.state.session_factory() as db:
        user = User(
            email=email,
            full_name="Other Owner",
            password_hash=hash_password(password, iterations=100_000),
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return user


def test_dns_records_endpoints_require_authentication(client: TestClient) -> None:
    base = "/api/v1/hosted-zones/Z0000000000000001/records"
    assert client.get(base).status_code == 401
    assert (
        client.post(
            base,
            json={"name": "@", "record_type": "A", "ttl": 300, "values": ["203.0.113.1"]},
        ).status_code
        == 401
    )
    assert client.get(f"{base}/rec-1").status_code == 401
    assert client.patch(f"{base}/rec-1", json={"ttl": 600}).status_code == 401
    assert client.delete(f"{base}/rec-1").status_code == 401


def test_all_nine_dns_record_types_crud_and_zone_record_count(
    client: TestClient,
    test_settings: Settings,
) -> None:
    _login(
        client,
        email=test_settings.demo_user_email,
        password=test_settings.demo_user_password,
    )
    zone = _create_zone(client, "example.com")
    zone_id = zone["id"]
    base = f"/api/v1/hosted-zones/{zone_id}/records"

    nine_records: list[tuple[dict[str, Any], str, list[str]]] = [
        (
            {
                "name": "@",
                "record_type": "A",
                "ttl": 300,
                "values": ["203.0.113.10", "203.0.113.11"],
                "comment": "Apex IPv4",
            },
            "example.com",
            ["203.0.113.10", "203.0.113.11"],
        ),
        (
            {
                "name": "Example.COM.",
                "record_type": "AAAA",
                "ttl": 300,
                "values": ["2001:0DB8:0000:0000:0000:0000:0000:0001"],
            },
            "example.com",
            ["2001:db8::1"],
        ),
        (
            {
                "name": "Blog.Example.COM.",
                "record_type": "CNAME",
                "ttl": 600,
                "values": [" blog-host.example.net. "],
            },
            "blog.example.com",
            ["blog-host.example.net"],
        ),
        (
            {
                "name": "_dmarc.example.com",
                "record_type": "TXT",
                "ttl": 3600,
                "values": ["v=DMARC1; p=reject; rua=mailto:dmarc@example.com"],
            },
            "_dmarc.example.com",
            ['"v=DMARC1; p=reject; rua=mailto:dmarc@example.com"'],
        ),
        (
            {
                "name": "@",
                "record_type": "MX",
                "ttl": 3600,
                "values": ["10 Mail1.Example.COM.", "20 mail2.example.com"],
            },
            "example.com",
            ["10 mail1.example.com", "20 mail2.example.com"],
        ),
        (
            {
                "name": "delegated.example.com",
                "record_type": "NS",
                "ttl": 86400,
                "values": ["NS1.Example.NET.", "ns2.example.net"],
            },
            "delegated.example.com",
            ["ns1.example.net", "ns2.example.net"],
        ),
        (
            {
                "name": "10.113.0.203.example.com",
                "record_type": "PTR",
                "ttl": 300,
                "values": ["Host10.Example.COM."],
            },
            "10.113.0.203.example.com",
            ["host10.example.com"],
        ),
        (
            {
                "name": "_sip._tcp.example.com.",
                "record_type": "SRV",
                "ttl": 300,
                "values": ["10 60 5060 SIP1.Example.COM."],
            },
            "_sip._tcp.example.com",
            ["10 60 5060 sip1.example.com"],
        ),
        (
            {
                "name": "@",
                "record_type": "CAA",
                "ttl": 3600,
                "values": [
                    '0 ISSUE "LetsEncrypt.ORG."',
                    '0 iodef "mailto:Security@Example.COM"',
                ],
            },
            "example.com",
            ['0 issue "letsencrypt.org"', '0 iodef "mailto:Security@example.com"'],
        ),
    ]

    created_ids: dict[str, str] = {}
    for payload, expected_name, expected_values in nine_records:
        resp = client.post(base, json=payload)
        assert resp.status_code == 201, resp.text
        body = resp.json()
        assert body["hosted_zone_id"] == zone_id
        assert body["name"] == expected_name
        assert body["record_type"] == payload["record_type"]
        assert body["ttl"] == payload["ttl"]
        assert body["values"] == expected_values
        assert body["routing_policy"] == "simple"
        created_ids[payload["record_type"]] = body["id"]

    # Hosted zone derived record_count must equal 9.
    zone_detail = client.get(f"/api/v1/hosted-zones/{zone_id}")
    assert zone_detail.status_code == 200
    assert zone_detail.json()["record_count"] == 9

    # GET detail for TXT record and PATCH it (verifying idempotent quoting & field update).
    txt_id = created_ids["TXT"]
    detail_resp = client.get(f"{base}/{txt_id}")
    assert detail_resp.status_code == 200
    assert detail_resp.json()["values"] == ['"v=DMARC1; p=reject; rua=mailto:dmarc@example.com"']

    patch_resp = client.patch(
        f"{base}/{txt_id}",
        json={"ttl": 1800, "comment": "Updated DMARC policy"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["ttl"] == 1800
    assert patch_resp.json()["comment"] == "Updated DMARC policy"
    assert patch_resp.json()["values"] == ['"v=DMARC1; p=reject; rua=mailto:dmarc@example.com"']

    # DELETE one record -> 204, zone record_count drops to 8.
    del_resp = client.delete(f"{base}/{created_ids['PTR']}")
    assert del_resp.status_code == 204
    assert client.get(f"{base}/{created_ids['PTR']}").status_code == 404
    assert client.get(f"/api/v1/hosted-zones/{zone_id}").json()["record_count"] == 8

    # Deleting the Hosted Zone cascades all remaining child DNS records.
    assert client.delete(f"/api/v1/hosted-zones/{zone_id}").status_code == 204
    with client.app.state.session_factory() as db:
        remaining = db.scalars(select(DnsRecord).where(DnsRecord.hosted_zone_id == zone_id)).all()
        assert remaining == []


def test_cname_apex_coexistence_duplicate_and_patch_conflict_rules(
    client: TestClient,
    test_settings: Settings,
) -> None:
    _login(
        client,
        email=test_settings.demo_user_email,
        password=test_settings.demo_user_password,
    )
    zone = _create_zone(client, "conflict.example.com")
    zone_id = zone["id"]
    base = f"/api/v1/hosted-zones/{zone_id}/records"

    # 1. CNAME at zone apex (@ or full domain) is rejected with 422.
    for apex_name in ("@", "conflict.example.com", "CONFLICT.EXAMPLE.COM."):
        apex_cname = client.post(
            base,
            json={"name": apex_name, "record_type": "CNAME", "values": ["target.example.net"]},
        )
        assert apex_cname.status_code == 422
        assert apex_cname.json()["code"] == "CNAME_APEX_NOT_ALLOWED"

    # 2. Create A record at app.conflict.example.com and CNAME at alias.conflict.example.com.
    a_resp = client.post(
        base,
        json={"name": "app.conflict.example.com", "record_type": "A", "values": ["203.0.113.5"]},
    )
    assert a_resp.status_code == 201
    a_id = a_resp.json()["id"]

    cname_resp = client.post(
        base,
        json={
            "name": "alias.conflict.example.com",
            "record_type": "CNAME",
            "values": ["app.conflict.example.com"],
        },
    )
    assert cname_resp.status_code == 201
    cname_id = cname_resp.json()["id"]

    # 3. Duplicate (name, type) -> 409 DNS_RECORD_ALREADY_EXISTS.
    dup_a = client.post(
        base,
        json={
            "name": "APP.CONFLICT.EXAMPLE.COM.",
            "record_type": "A",
            "values": ["203.0.113.6"],
        },
    )
    assert dup_a.status_code == 409
    assert dup_a.json()["code"] == "DNS_RECORD_ALREADY_EXISTS"

    dup_cname = client.post(
        base,
        json={
            "name": "ALIAS.CONFLICT.EXAMPLE.COM.",
            "record_type": "CNAME",
            "values": ["other.example.net"],
        },
    )
    assert dup_cname.status_code == 409
    assert dup_cname.json()["code"] == "DNS_RECORD_ALREADY_EXISTS"

    # 4. CNAME cannot coexist with existing A record, and TXT cannot coexist with existing CNAME.
    cname_on_a = client.post(
        base,
        json={
            "name": "app.conflict.example.com",
            "record_type": "CNAME",
            "values": ["target.example.net"],
        },
    )
    assert cname_on_a.status_code == 409
    assert cname_on_a.json()["code"] == "DNS_RECORD_CNAME_CONFLICT"

    txt_on_cname = client.post(
        base,
        json={
            "name": "alias.conflict.example.com",
            "record_type": "TXT",
            "values": ['"not allowed alongside CNAME"'],
        },
    )
    assert txt_on_cname.status_code == 409
    assert txt_on_cname.json()["code"] == "DNS_RECORD_CNAME_CONFLICT"

    # 5. PATCH conflict checks:
    # - Moving A record onto alias.conflict.example.com (which has a CNAME) -> 409
    patch_onto_cname = client.patch(
        f"{base}/{a_id}",
        json={"name": "alias.conflict.example.com"},
    )
    assert patch_onto_cname.status_code == 409
    assert patch_onto_cname.json()["code"] == "DNS_RECORD_CNAME_CONFLICT"

    # - Moving CNAME record to zone apex -> 422
    patch_cname_to_apex = client.patch(f"{base}/{cname_id}", json={"name": "@"})
    assert patch_cname_to_apex.status_code == 422
    assert patch_cname_to_apex.json()["code"] == "CNAME_APEX_NOT_ALLOWED"

    # - Changing record_type from A to AAAA without updating IPv4 values -> 422
    patch_incompatible_type = client.patch(f"{base}/{a_id}", json={"record_type": "AAAA"})
    assert patch_incompatible_type.status_code == 422
    assert patch_incompatible_type.json()["code"] == "VALIDATION_ERROR"

    # Verify original A record remained completely unchanged after failed PATCH attempts.
    verify_a = client.get(f"{base}/{a_id}").json()
    assert verify_a["name"] == "app.conflict.example.com"
    assert verify_a["record_type"] == "A"
    assert verify_a["values"] == ["203.0.113.5"]


def test_database_level_cname_triggers_protect_concurrent_races_and_migrations(
    client: TestClient,
    test_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    _login(
        client,
        email=test_settings.demo_user_email,
        password=test_settings.demo_user_password,
    )
    zone = _create_zone(client, "race.example.com")
    zone_id = zone["id"]
    base = f"/api/v1/hosted-zones/{zone_id}/records"

    # Create an A record first.
    resp = client.post(
        base,
        json={"name": "svc.race.example.com", "record_type": "A", "values": ["203.0.113.99"]},
    )
    assert resp.status_code == 201

    # Simulate a concurrent request where _check_conflicts ran just before the competing commit.
    monkeypatch.setattr(DnsRecordService, "_check_conflicts", lambda *_args, **_kwargs: None)

    racing_cname = client.post(
        base,
        json={
            "name": "svc.race.example.com",
            "record_type": "CNAME",
            "values": ["target.example.net"],
        },
    )
    assert racing_cname.status_code == 409
    assert racing_cname.json()["code"] == "DNS_RECORD_CNAME_CONFLICT"

    # Direct ORM insert bypassing service must also fail at SQLite trigger level.
    with client.app.state.session_factory() as db:
        db.add(
            DnsRecord(
                hosted_zone_id=zone_id,
                name="race.example.com",
                record_type="CNAME",
                ttl=300,
                values_json=json.dumps(["target.example.net"]),
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

    # Pre-existing legacy DB with an apex CNAME fails migration safely without deleting data.
    legacy_db = tmp_path / "legacy_cname_conflict.db"
    conn = sqlite3.connect(legacy_db)
    try:
        conn.executescript(
            """
            CREATE TABLE users (
                id VARCHAR(36) PRIMARY KEY, email VARCHAR(255) UNIQUE,
                full_name VARCHAR(120), password_hash VARCHAR(255),
                is_active BOOLEAN, created_at DATETIME, updated_at DATETIME
            );
            CREATE TABLE hosted_zones (
                id VARCHAR(32) PRIMARY KEY, owner_id VARCHAR(36),
                name VARCHAR(255), normalized_name VARCHAR(255),
                zone_type VARCHAR(16), comment TEXT,
                created_at DATETIME, updated_at DATETIME
            );
            CREATE TABLE dns_records (
                id VARCHAR(36) PRIMARY KEY, hosted_zone_id VARCHAR(32),
                name VARCHAR(255), normalized_name VARCHAR(255),
                record_type VARCHAR(10), ttl INTEGER, values_json TEXT,
                routing_policy VARCHAR(32), comment TEXT,
                created_at DATETIME, updated_at DATETIME
            );
            INSERT INTO users VALUES ('u1', 'u@example.com', 'U', 'h', 1,
                '2026-01-01 00:00:00', '2026-01-01 00:00:00');
            INSERT INTO hosted_zones VALUES ('Z1', 'u1', 'example.com', 'example.com',
                'public', '', '2026-01-01 00:00:00', '2026-01-01 00:00:00');
            INSERT INTO dns_records VALUES ('r1', 'Z1', 'example.com', 'example.com',
                'CNAME', 300, '["target.example.net"]', 'simple', '',
                '2026-01-01 00:00:00', '2026-01-01 00:00:00');
            """
        )
        conn.commit()
    finally:
        conn.close()

    engine = create_db_engine(f"sqlite:///{legacy_db}")
    try:
        with pytest.raises(SchemaMigrationError, match="CNAME"):
            migrate_sqlite_schema(engine)
    finally:
        engine.dispose()

    verify_conn = sqlite3.connect(legacy_db)
    try:
        count_row = verify_conn.execute("SELECT COUNT(*) FROM dns_records").fetchone()
        assert count_row == (1,)
    finally:
        verify_conn.close()


def test_cross_user_cross_zone_idor_and_mass_assignment_protection(
    client: TestClient,
    test_settings: Settings,
) -> None:
    _create_user(client, email="intruder@route53.local", password="IntruderPassword!1")

    # User A creates two zones and one record in each.
    _login(
        client,
        email=test_settings.demo_user_email,
        password=test_settings.demo_user_password,
    )
    zone_one = _create_zone(client, "one.example.com")
    zone_two = _create_zone(client, "two.example.com")

    rec_two_resp = client.post(
        f"/api/v1/hosted-zones/{zone_two['id']}/records",
        json={"name": "api.two.example.com", "record_type": "A", "values": ["203.0.113.2"]},
    )
    assert rec_two_resp.status_code == 201
    rec_two_id = rec_two_resp.json()["id"]

    # Cross-zone access (same owner, wrong zone_id in URL) -> 404 DNS_RECORD_NOT_FOUND.
    wrong_zone_base = f"/api/v1/hosted-zones/{zone_one['id']}/records/{rec_two_id}"
    assert client.get(wrong_zone_base).status_code == 404
    assert client.patch(wrong_zone_base, json={"ttl": 900}).status_code == 404
    assert client.delete(wrong_zone_base).status_code == 404

    # Mass-assignment & invalid payload tests -> 422.
    base_one = f"/api/v1/hosted-zones/{zone_one['id']}/records"
    for bad_payload in (
        {
            "name": "@",
            "record_type": "A",
            "values": ["203.0.113.1"],
            "hosted_zone_id": zone_two["id"],
        },
        {
            "name": "@",
            "record_type": "A",
            "values": ["203.0.113.1"],
            "owner_id": "forged-owner",
        },
        {
            "name": "@",
            "record_type": "A",
            "values": ["203.0.113.1"],
            "id": "forged-id",
        },
        {
            "name": "outside.otherdomain.org",
            "record_type": "A",
            "values": ["203.0.113.1"],
        },
        {
            "name": "@",
            "record_type": "A",
            "ttl": True,
            "values": ["203.0.113.1"],
        },
        {
            "name": "@",
            "record_type": "A",
            "ttl": -10,
            "values": ["203.0.113.1"],
        },
    ):
        assert client.post(base_one, json=bad_payload).status_code == 422

    for bad_patch in (
        {},
        {"ttl": None},
        {"hosted_zone_id": zone_one["id"]},
        {"id": "new-id"},
        {"owner_id": "forged"},
    ):
        assert (
            client.patch(
                f"/api/v1/hosted-zones/{zone_two['id']}/records/{rec_two_id}",
                json=bad_patch,
            ).status_code
            == 422
        )

    # Switch to User B (intruder) -> all operations against User A's zone return 404.
    _login(client, email="intruder@route53.local", password="IntruderPassword!1")
    base_two = f"/api/v1/hosted-zones/{zone_two['id']}/records"
    assert client.get(base_two).status_code == 404
    assert (
        client.post(
            base_two,
            json={"name": "@", "record_type": "A", "values": ["203.0.113.9"]},
        ).status_code
        == 404
    )
    assert client.get(f"{base_two}/{rec_two_id}").status_code == 404
    assert client.patch(f"{base_two}/{rec_two_id}", json={"ttl": 120}).status_code == 404
    assert client.delete(f"{base_two}/{rec_two_id}").status_code == 404


def test_dns_records_search_filter_sort_and_pagination(
    client: TestClient,
    test_settings: Settings,
) -> None:
    _login(
        client,
        email=test_settings.demo_user_email,
        password=test_settings.demo_user_password,
    )
    zone = _create_zone(client, "query.example.com")
    base = f"/api/v1/hosted-zones/{zone['id']}/records"

    seed_records = [
        {"name": "@", "record_type": "A", "ttl": 60, "values": ["198.51.100.1"]},
        {
            "name": "api.query.example.com",
            "record_type": "A",
            "ttl": 300,
            "values": ["198.51.100.2"],
        },
        {
            "name": "cdn.query.example.com",
            "record_type": "CNAME",
            "ttl": 900,
            "values": ["d111.cloudfront.net"],
        },
        {
            "name": "*.query.example.com",
            "record_type": "TXT",
            "ttl": 120,
            "values": ['"100% wildcard_check"'],
        },
        {
            "name": "@",
            "record_type": "MX",
            "ttl": 3600,
            "values": ["10 mail.query.example.com"],
        },
    ]
    for item in seed_records:
        assert client.post(base, json=item).status_code == 201

    # Filter by record_type
    only_a = client.get(base, params={"record_type": "A"})
    assert only_a.status_code == 200
    assert only_a.json()["total"] == 2
    assert all(r["record_type"] == "A" for r in only_a.json()["items"])

    # Search by uppercase + trailing-dot name, by value, by '@' apex, and by LIKE special chars
    by_fqdn = client.get(base, params={"search": "API.QUERY.EXAMPLE.COM."})
    assert [r["name"] for r in by_fqdn.json()["items"]] == ["api.query.example.com"]

    by_value = client.get(base, params={"search": "cloudfront.net"})
    assert [r["record_type"] for r in by_value.json()["items"]] == ["CNAME"]

    by_apex = client.get(base, params={"search": "@"})
    assert by_apex.json()["total"] == 2
    assert all(r["name"] == "query.example.com" for r in by_apex.json()["items"])

    by_percent = client.get(base, params={"search": "100%"})
    assert [r["record_type"] for r in by_percent.json()["items"]] == ["TXT"]

    # Sort by TTL descending + pagination
    p1 = client.get(
        base, params={"sort_by": "ttl", "sort_order": "desc", "page": 1, "page_size": 2}
    )
    p2 = client.get(
        base, params={"sort_by": "ttl", "sort_order": "desc", "page": 2, "page_size": 2}
    )
    p3 = client.get(
        base, params={"sort_by": "ttl", "sort_order": "desc", "page": 3, "page_size": 2}
    )
    assert [r["ttl"] for r in p1.json()["items"]] == [3600, 900]
    assert [r["ttl"] for r in p2.json()["items"]] == [300, 120]
    assert [r["ttl"] for r in p3.json()["items"]] == [60]
    assert p1.json()["total"] == 5
    assert p1.json()["total_pages"] == 3

    # Invalid query params -> 422
    for bad_params in (
        {"page": 0},
        {"page_size": 0},
        {"page_size": 101},
        {"record_type": "SOA"},
        {"sort_by": "values_json"},
        {"sort_order": "invalid"},
    ):
        assert client.get(base, params=bad_params).status_code == 422


def test_values_json_validation_across_orm_sql_migration_and_corrupted_reads(
    client: TestClient,
    test_settings: Settings,
    tmp_path: Path,
) -> None:
    _login(
        client,
        email=test_settings.demo_user_email,
        password=test_settings.demo_user_password,
    )
    zone = _create_zone(client, "jsoncheck.example.com")
    zone_id = zone["id"]
    base = f"/api/v1/hosted-zones/{zone_id}/records"

    valid_resp = client.post(
        base,
        json={"name": "ok.jsoncheck.example.com", "record_type": "A", "values": ["203.0.113.1"]},
    )
    assert valid_resp.status_code == 201
    rec_id = valid_resp.json()["id"]

    # 1. Direct ORM insert & update with malformed values_json must fail.
    with client.app.state.session_factory() as db:
        for bad_json in ("not-json", "{}", "[]", "[123]", '[""]', "null"):
            with pytest.raises(ValueError):
                DnsRecord(
                    hosted_zone_id=zone_id,
                    name="bad.jsoncheck.example.com",
                    record_type="A",
                    ttl=300,
                    values_json=bad_json,
                )

        existing = db.get(DnsRecord, rec_id)
        assert existing is not None
        with pytest.raises(ValueError):
            existing.values_json = "not-json"

        with pytest.raises(ValueError, match="Bulk UPDATE"):
            db.execute(
                update(DnsRecord).where(DnsRecord.id == rec_id).values(values_json="not-json")
            )

        # 2. Raw SQL INSERT & UPDATE with malformed values_json fail at SQLite CHECK constraint.
        with pytest.raises(IntegrityError):
            db.execute(
                text(
                    "INSERT INTO dns_records (id, hosted_zone_id, name, normalized_name, "
                    "record_type, ttl, values_json, routing_policy, comment, "
                    "created_at, updated_at) "
                    "VALUES ('raw-bad', :zid, 'raw.jsoncheck.example.com', "
                    "'raw.jsoncheck.example.com', 'A', 300, 'not-json', 'simple', '', "
                    "'2026-01-01 00:00:00', '2026-01-01 00:00:00')"
                ),
                {"zid": zone_id},
            )
            db.commit()
        db.rollback()

        with pytest.raises(IntegrityError):
            db.execute(
                text("UPDATE dns_records SET values_json = 'not-json' WHERE id = :rid"),
                {"rid": rec_id},
            )
            db.commit()
        db.rollback()

    # Valid record remains readable.
    assert client.get(f"{base}/{rec_id}").status_code == 200

    # 3. Simulate externally corrupted legacy data (bypassing CHECK externally) and verify
    #    reads return a controlled structured error rather than unhandled JSONDecodeError or [].
    with client.app.state.engine.connect() as conn:
        raw_dbapi = conn.connection.driver_connection
        raw_dbapi.execute("PRAGMA ignore_check_constraints = ON")
        try:
            raw_dbapi.execute(
                "UPDATE dns_records SET values_json = 'not-json' WHERE id = ?",
                (rec_id,),
            )
            raw_dbapi.commit()
        finally:
            raw_dbapi.execute("PRAGMA ignore_check_constraints = OFF")

    corrupt_detail = client.get(f"{base}/{rec_id}")
    assert corrupt_detail.status_code == 500
    assert corrupt_detail.json()["code"] == "CORRUPTED_RECORD_DATA"
    assert "not-json" not in corrupt_detail.json()["message"]

    corrupt_list = client.get(base)
    assert corrupt_list.status_code == 500
    assert corrupt_list.json()["code"] == "CORRUPTED_RECORD_DATA"

    # 4. Migration preflight rejects legacy databases containing malformed values_json safely.
    legacy_bad_json_db = tmp_path / "legacy_bad_values_json.db"
    raw_conn = sqlite3.connect(legacy_bad_json_db)
    try:
        raw_conn.executescript(
            """
            CREATE TABLE users (
                id VARCHAR(36) PRIMARY KEY, email VARCHAR(255) UNIQUE,
                full_name VARCHAR(120), password_hash VARCHAR(255),
                is_active BOOLEAN, created_at DATETIME, updated_at DATETIME
            );
            CREATE TABLE hosted_zones (
                id VARCHAR(32) PRIMARY KEY, owner_id VARCHAR(36),
                name VARCHAR(255), normalized_name VARCHAR(255),
                zone_type VARCHAR(16), comment TEXT,
                created_at DATETIME, updated_at DATETIME
            );
            CREATE TABLE dns_records (
                id VARCHAR(36) PRIMARY KEY, hosted_zone_id VARCHAR(32),
                name VARCHAR(255), normalized_name VARCHAR(255),
                record_type VARCHAR(10), ttl INTEGER, values_json TEXT,
                routing_policy VARCHAR(32), comment TEXT,
                created_at DATETIME, updated_at DATETIME
            );
            INSERT INTO users VALUES ('u1', 'u@example.com', 'U', 'h', 1,
                '2026-01-01 00:00:00', '2026-01-01 00:00:00');
            INSERT INTO hosted_zones VALUES ('Z1', 'u1', 'example.com', 'example.com',
                'public', '', '2026-01-01 00:00:00', '2026-01-01 00:00:00');
            INSERT INTO dns_records VALUES ('r-bad-json', 'Z1', 'a.example.com', 'a.example.com',
                'A', 300, 'not-json', 'simple', '',
                '2026-01-01 00:00:00', '2026-01-01 00:00:00');
            """
        )
        raw_conn.commit()
    finally:
        raw_conn.close()

    mig_engine = create_db_engine(f"sqlite:///{legacy_bad_json_db}")
    try:
        with pytest.raises(SchemaMigrationError, match="corrupted values_json"):
            migrate_sqlite_schema(mig_engine)
    finally:
        mig_engine.dispose()

    verify_conn = sqlite3.connect(legacy_bad_json_db)
    try:
        row = verify_conn.execute("SELECT id, values_json FROM dns_records").fetchone()
        assert row == ("r-bad-json", "not-json")
    finally:
        verify_conn.close()


def test_cname_migration_preflight_runs_inside_begin_immediate_and_restores_fk_on_failure(
    tmp_path: Path,
) -> None:
    db_file = tmp_path / "lock_order_migration.db"
    conn = sqlite3.connect(db_file)
    try:
        conn.executescript(
            """
            CREATE TABLE users (
                id VARCHAR(36) PRIMARY KEY, email VARCHAR(255) UNIQUE,
                full_name VARCHAR(120), password_hash VARCHAR(255),
                is_active BOOLEAN, created_at DATETIME, updated_at DATETIME
            );
            CREATE TABLE hosted_zones (
                id VARCHAR(32) PRIMARY KEY, owner_id VARCHAR(36),
                name VARCHAR(255), normalized_name VARCHAR(255),
                zone_type VARCHAR(16), comment TEXT,
                created_at DATETIME, updated_at DATETIME
            );
            CREATE TABLE dns_records (
                id VARCHAR(36) PRIMARY KEY, hosted_zone_id VARCHAR(32),
                name VARCHAR(255), normalized_name VARCHAR(255),
                record_type VARCHAR(10), ttl INTEGER, values_json TEXT,
                routing_policy VARCHAR(32), comment TEXT,
                created_at DATETIME, updated_at DATETIME
            );
            INSERT INTO users VALUES ('u1', 'u@example.com', 'U', 'h', 1,
                '2026-01-01 00:00:00', '2026-01-01 00:00:00');
            INSERT INTO hosted_zones VALUES ('Z1', 'u1', 'example.com', 'example.com',
                'public', '', '2026-01-01 00:00:00', '2026-01-01 00:00:00');
            INSERT INTO dns_records VALUES ('r1', 'Z1', 'app.example.com', 'app.example.com',
                'CNAME', 300, '["target.example.net"]', 'simple', '',
                '2026-01-01 00:00:00', '2026-01-01 00:00:00');
            INSERT INTO dns_records VALUES ('r2', 'Z1', 'app.example.com', 'app.example.com',
                'A', 300, '["203.0.113.5"]', 'simple', '',
                '2026-01-01 00:00:00', '2026-01-01 00:00:00');
            """
        )
        conn.commit()
    finally:
        conn.close()

    traced_statements: list[str] = []
    engine = create_db_engine(f"sqlite:///{db_file}")
    from sqlalchemy import event as sa_event

    def attach_sqlite_tracer(dbapi_connection: Any, _record: Any) -> None:
        dbapi_connection.set_trace_callback(lambda sql: traced_statements.append(sql.strip()))

    sa_event.listen(engine, "connect", attach_sqlite_tracer)
    try:
        with pytest.raises(SchemaMigrationError, match="conflicting CNAME"):
            migrate_sqlite_schema(engine)

        # Verify PRAGMA foreign_keys = OFF ran before BEGIN IMMEDIATE, BEGIN IMMEDIATE ran
        # before the CNAME preflight SELECT, ROLLBACK ran on failure, and foreign_keys = ON
        # was restored afterward.
        fk_off_idx = next(
            i for i, s in enumerate(traced_statements) if "PRAGMA foreign_keys = OFF" in s
        )
        begin_idx = next(
            i for i, s in enumerate(traced_statements) if s.upper() == "BEGIN IMMEDIATE"
        )
        cname_preflight_idx = next(
            i
            for i, s in enumerate(traced_statements)
            if "WHERE r.record_type = 'CNAME'" in s or "WHERE c.record_type = 'CNAME'" in s
        )
        rollback_idx = next(i for i, s in enumerate(traced_statements) if s.upper() == "ROLLBACK")
        fk_on_after_rollback = [
            i
            for i, s in enumerate(traced_statements)
            if "PRAGMA foreign_keys = ON" in s and i > rollback_idx
        ]

        assert fk_off_idx < begin_idx < cname_preflight_idx < rollback_idx
        assert len(fk_on_after_rollback) >= 1

        with engine.connect() as check_conn:
            assert check_conn.execute(text("PRAGMA foreign_keys")).scalar_one() == 1
            assert check_conn.execute(text("SELECT COUNT(*) FROM dns_records")).scalar_one() == 2
    finally:
        engine.dispose()


def test_private_numeric_tld_hosted_zone_and_records_end_to_end(
    client: TestClient,
    test_settings: Settings,
) -> None:
    _login(
        client,
        email=test_settings.demo_user_email,
        password=test_settings.demo_user_password,
    )
    zone = _create_zone(client, "Corp.123.")
    assert zone["name"] == "corp.123"
    zone_id = zone["id"]

    # Hosted zone remains readable and editable.
    patch_zone = client.patch(
        f"/api/v1/hosted-zones/{zone_id}",
        json={"zone_type": "private", "comment": "Internal numeric-TLD zone"},
    )
    assert patch_zone.status_code == 200

    base = f"/api/v1/hosted-zones/{zone_id}/records"
    assert (
        client.post(
            base,
            json={"name": "api.corp.123", "record_type": "A", "values": ["10.0.0.10"]},
        ).status_code
        == 201
    )
    assert (
        client.post(
            base,
            json={"name": "app.corp.123", "record_type": "CNAME", "values": ["api.corp.123"]},
        ).status_code
        == 201
    )
    assert (
        client.post(
            base,
            json={"name": "mail.corp.123", "record_type": "A", "values": ["10.0.0.25"]},
        ).status_code
        == 201
    )
    assert (
        client.post(
            base,
            json={"name": "@", "record_type": "MX", "values": ["10 mail.corp.123"]},
        ).status_code
        == 201
    )
    assert (
        client.post(
            base,
            json={"name": "@", "record_type": "SRV", "values": ["0 0 0 ."]},
        ).status_code
        == 201
    )
    assert (
        client.post(
            base,
            json={"name": "@", "record_type": "CAA", "values": ['0 iodef "https://127.0.0.1/caa"']},
        ).status_code
        == 201
    )
    # Existing zone and records remain readable.
    list_records = client.get(base)
    assert list_records.status_code == 200
    assert list_records.json()["total"] == 6

    # IPv4 literal as CNAME target is still rejected with 422.
    bad_ip_target = client.post(
        base,
        json={"name": "bad.corp.123", "record_type": "CNAME", "values": ["10.0.0.10"]},
    )
    assert bad_ip_target.status_code == 422

    # Hosted Zone API creation with an IPv4 literal must be rejected with 422.
    for ip_zone_name in ("192.0.2.1", "192.0.2.1.", "127.0.0.1"):
        ip_zone_resp = client.post("/api/v1/hosted-zones", json={"name": ip_zone_name})
        assert ip_zone_resp.status_code == 422
        assert ip_zone_resp.json()["code"] == "VALIDATION_ERROR"

    # Direct ORM insertion and direct SQL insertion of an IPv4 Hosted Zone must be rejected.
    with client.app.state.session_factory() as db:
        owner = db.scalar(select(User).where(User.email == test_settings.demo_user_email))
        assert owner is not None

        with pytest.raises(ValueError, match="IPv4 address literal"):
            HostedZone(owner_id=owner.id, name="192.0.2.1", zone_type="public")

        with pytest.raises(IntegrityError):
            db.execute(
                text(
                    "INSERT INTO hosted_zones (id, owner_id, name, normalized_name, zone_type, "
                    "comment, created_at, updated_at) "
                    "VALUES ('ZIPV4000000000001', :oid, '192.0.2.1', '192.0.2.1', 'public', '', "
                    "'2026-01-01 00:00:00', '2026-01-01 00:00:00')"
                ),
                {"oid": owner.id},
            )
            db.commit()
        db.rollback()


def test_direct_sql_cname_insert_and_update_triggers(
    client: TestClient,
    test_settings: Settings,
) -> None:
    """Directly execute SQL INSERT and UPDATE against SQLite to verify both CNAME triggers."""
    _login(
        client,
        email=test_settings.demo_user_email,
        password=test_settings.demo_user_password,
    )
    zone = _create_zone(client, "trig.example.com")
    zone_id = zone["id"]
    engine = client.app.state.engine

    insert_sql = text(
        "INSERT INTO dns_records (id, hosted_zone_id, name, normalized_name, record_type, "
        "ttl, values_json, routing_policy, comment, created_at, updated_at) "
        "VALUES (:id, :zid, :name, :name, :rtype, 300, :vals, 'simple', '', "
        "'2026-01-01 00:00:00', '2026-01-01 00:00:00')"
    )

    # 1. Direct SQL INSERT: CNAME first -> another record type at same owner name fails.
    with engine.begin() as conn:
        conn.execute(
            insert_sql,
            {
                "id": "sql-cname-1",
                "zid": zone_id,
                "name": "c1.trig.example.com",
                "rtype": "CNAME",
                "vals": '["target.example.net"]',
            },
        )

    with pytest.raises(IntegrityError, match="CNAME_CONFLICT"), engine.begin() as conn:
        conn.execute(
            insert_sql,
            {
                "id": "sql-a-conflict",
                "zid": zone_id,
                "name": "c1.trig.example.com",
                "rtype": "A",
                "vals": '["203.0.113.1"]',
            },
        )

    # 2. Direct SQL INSERT (reverse order): A first -> CNAME at same owner name fails.
    with engine.begin() as conn:
        conn.execute(
            insert_sql,
            {
                "id": "sql-a-1",
                "zid": zone_id,
                "name": "a1.trig.example.com",
                "rtype": "A",
                "vals": '["203.0.113.2"]',
            },
        )
        # Non-conflicting sibling record type (TXT alongside A) succeeds.
        conn.execute(
            insert_sql,
            {
                "id": "sql-txt-1",
                "zid": zone_id,
                "name": "a1.trig.example.com",
                "rtype": "TXT",
                "vals": '["\\"ok\\""]',
            },
        )

    with pytest.raises(IntegrityError, match="CNAME_CONFLICT"), engine.begin() as conn:
        conn.execute(
            insert_sql,
            {
                "id": "sql-cname-conflict",
                "zid": zone_id,
                "name": "a1.trig.example.com",
                "rtype": "CNAME",
                "vals": '["target.example.net"]',
            },
        )

    # Direct SQL INSERT of CNAME at zone apex fails.
    with pytest.raises(IntegrityError, match="CNAME_AT_ZONE_APEX"), engine.begin() as conn:
        conn.execute(
            insert_sql,
            {
                "id": "sql-cname-apex",
                "zid": zone_id,
                "name": "trig.example.com",
                "rtype": "CNAME",
                "vals": '["target.example.net"]',
            },
        )

    # 3. Direct SQL UPDATE into CNAME conflict or apex CNAME fails.
    with pytest.raises(IntegrityError, match="CNAME_CONFLICT"), engine.begin() as conn:
        conn.execute(
            text(
                "UPDATE dns_records SET record_type = 'CNAME', "
                "values_json = '[\"target.example.net\"]' WHERE id = 'sql-txt-1'"
            )
        )

    with pytest.raises(IntegrityError, match="CNAME_CONFLICT"), engine.begin() as conn:
        conn.execute(
            text(
                "UPDATE dns_records SET name = 'c1.trig.example.com', "
                "normalized_name = 'c1.trig.example.com' WHERE id = 'sql-a-1'"
            )
        )

    with pytest.raises(IntegrityError, match="CNAME_AT_ZONE_APEX"), engine.begin() as conn:
        conn.execute(
            text(
                "UPDATE dns_records SET name = 'trig.example.com', "
                "normalized_name = 'trig.example.com' WHERE id = 'sql-cname-1'"
            )
        )

    # 4. Valid non-conflicting direct SQL UPDATE continues working.
    with engine.begin() as conn:
        conn.execute(
            text(
                "UPDATE dns_records SET name = 'c2.trig.example.com', "
                "normalized_name = 'c2.trig.example.com', ttl = 900 WHERE id = 'sql-cname-1'"
            )
        )

    with engine.connect() as conn:
        updated_row = conn.execute(
            text("SELECT name, ttl FROM dns_records WHERE id = 'sql-cname-1'")
        ).fetchone()
        assert updated_row == ("c2.trig.example.com", 900)
