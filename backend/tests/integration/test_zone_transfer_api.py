from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.security import hash_password
from app.db.models import User


def _login(client: TestClient, email: str, password: str) -> None:
    response = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert response.status_code == 200


def _create_zone(client: TestClient, name: str = "transfer.example.com") -> str:
    response = client.post(
        "/api/v1/hosted-zones",
        json={"name": name, "zone_type": "public", "comment": "Zone transfer test"},
    )
    assert response.status_code == 201
    return str(response.json()["id"])


def test_zone_transfer_endpoints_require_authentication(client: TestClient) -> None:
    assert (
        client.post(
            "/api/v1/hosted-zones/Z1234567890ABCDEF/records/bulk-delete",
            json={"record_ids": ["rec-1"]},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/hosted-zones/Z1234567890ABCDEF/records/import-bind",
            json={"content": "@ IN A 203.0.113.10", "dry_run": True},
        ).status_code
        == 401
    )
    assert (
        client.get("/api/v1/hosted-zones/Z1234567890ABCDEF/export?format=json").status_code == 401
    )


def test_bulk_delete_records_and_idor_protection(
    client: TestClient, test_settings: Settings
) -> None:
    _login(client, test_settings.demo_user_email, test_settings.demo_user_password)
    zone_id = _create_zone(client, "bulk.example.com")

    r1 = client.post(
        f"/api/v1/hosted-zones/{zone_id}/records",
        json={
            "name": "a.bulk.example.com",
            "record_type": "A",
            "ttl": 300,
            "values": ["203.0.113.1"],
        },
    ).json()["id"]
    r2 = client.post(
        f"/api/v1/hosted-zones/{zone_id}/records",
        json={
            "name": "b.bulk.example.com",
            "record_type": "A",
            "ttl": 300,
            "values": ["203.0.113.2"],
        },
    ).json()["id"]
    r3 = client.post(
        f"/api/v1/hosted-zones/{zone_id}/records",
        json={
            "name": "c.bulk.example.com",
            "record_type": "A",
            "ttl": 300,
            "values": ["203.0.113.3"],
        },
    ).json()["id"]

    # Create a second user and verify IDOR protection
    with client.app.state.session_factory() as db:  # type: ignore[union-attr]
        other_user = User(
            email="other-transfer@route53.local",
            full_name="Other User",
            password_hash=hash_password(
                "OtherPass!2026", iterations=test_settings.pbkdf2_iterations
            ),
            is_active=True,
        )
        db.add(other_user)
        db.commit()

    other_client = TestClient(client.app)  # type: ignore[arg-type]
    _login(other_client, "other-transfer@route53.local", "OtherPass!2026")
    assert (
        other_client.post(
            f"/api/v1/hosted-zones/{zone_id}/records/bulk-delete",
            json={"record_ids": [r1]},
        ).status_code
        == 404
    )
    assert other_client.get(f"/api/v1/hosted-zones/{zone_id}/export?format=bind").status_code == 404

    # Owner bulk deletes r1, r2, and a missing ID
    resp = client.post(
        f"/api/v1/hosted-zones/{zone_id}/records/bulk-delete",
        json={"record_ids": [r1, r2, "nonexistent-id"]},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["deleted_count"] == 2
    assert set(body["deleted_ids"]) == {r1, r2}
    assert body["not_found_ids"] == ["nonexistent-id"]

    zone_resp = client.get(f"/api/v1/hosted-zones/{zone_id}")
    assert zone_resp.status_code == 200
    assert zone_resp.json()["record_count"] == 1

    remaining = client.get(f"/api/v1/hosted-zones/{zone_id}/records").json()["items"]
    assert [item["id"] for item in remaining] == [r3]


def test_bind_import_preview_commit_and_export_round_trip(
    client: TestClient, test_settings: Settings
) -> None:
    _login(client, test_settings.demo_user_email, test_settings.demo_user_password)
    zone_id = _create_zone(client, "import.example.com")

    # Seed one existing record to trigger conflict detection
    client.post(
        f"/api/v1/hosted-zones/{zone_id}/records",
        json={
            "name": "import.example.com",
            "record_type": "A",
            "ttl": 300,
            "values": ["198.51.100.1"],
        },
    )

    bind_content = """
$ORIGIN import.example.com.
$TTL 600
@       IN A     203.0.113.10
www     IN CNAME target.example.net.
@       IN MX    10 mail.import.example.com.
@       IN TXT   "v=spf1 ~all"
bad     IN A     999.1.1.1
"""

    # 1. Dry-run preview does not mutate DB
    preview_resp = client.post(
        f"/api/v1/hosted-zones/{zone_id}/records/import-bind",
        json={"content": bind_content, "dry_run": True},
    )
    assert preview_resp.status_code == 200
    preview = preview_resp.json()
    assert preview["dry_run"] is True
    assert preview["ready_count"] == 3
    assert preview["conflict_count"] == 1
    assert preview["imported_count"] == 0
    assert len(preview["errors"]) == 1

    # Verify DB still only has the 1 seeded record
    assert client.get(f"/api/v1/hosted-zones/{zone_id}").json()["record_count"] == 1

    # 2. Strict import (skip_conflicts=False) rejects with 409
    strict_resp = client.post(
        f"/api/v1/hosted-zones/{zone_id}/records/import-bind",
        json={"content": bind_content, "dry_run": False, "skip_conflicts": False},
    )
    assert strict_resp.status_code == 409

    # 3. Safe import (skip_conflicts=True) imports the 3 ready records
    import_resp = client.post(
        f"/api/v1/hosted-zones/{zone_id}/records/import-bind",
        json={"content": bind_content, "dry_run": False, "skip_conflicts": True},
    )
    assert import_resp.status_code == 200
    imported = import_resp.json()
    assert imported["imported_count"] == 3
    assert len(imported["imported_records"]) == 3
    assert client.get(f"/api/v1/hosted-zones/{zone_id}").json()["record_count"] == 4

    # 4. Export as JSON (full)
    json_export = client.get(f"/api/v1/hosted-zones/{zone_id}/export?format=json")
    assert json_export.status_code == 200
    assert "attachment;" in json_export.headers["content-disposition"]
    assert "import.example.com.json" in json_export.headers["content-disposition"]
    export_data = json_export.json()
    assert export_data["hosted_zone"]["id"] == zone_id
    assert len(export_data["records"]) == 4

    # 5. Export selected records as JSON
    first_two_ids = [export_data["records"][0]["id"], export_data["records"][1]["id"]]
    partial_export = client.get(
        f"/api/v1/hosted-zones/{zone_id}/export",
        params={"format": "json", "record_ids": ",".join(first_two_ids)},
    )
    assert partial_export.status_code == 200
    assert len(partial_export.json()["records"]) == 2

    # 6. Export as BIND zone file
    bind_export = client.get(f"/api/v1/hosted-zones/{zone_id}/export?format=bind")
    assert bind_export.status_code == 200
    assert "import.example.com.zone" in bind_export.headers["content-disposition"]
    assert "$ORIGIN import.example.com." in bind_export.text
    assert "IN\tCNAME\ttarget.example.net." in bind_export.text
    assert "IN\tMX\t10 mail.import.example.com." in bind_export.text


def test_strict_bind_import_aborts_on_parse_errors_with_zero_conflicts(
    client: TestClient, test_settings: Settings
) -> None:
    _login(client, test_settings.demo_user_email, test_settings.demo_user_password)
    zone_id = _create_zone(client, "strict-parse.example.com")

    # One valid ready record + one malformed A record, zero existing conflicts
    bind_content = """
$ORIGIN strict-parse.example.com.
$TTL 300
good    IN A 203.0.113.10
bad     IN A 999.999.999.999
"""

    # Strict mode (skip_conflicts=False) must abort and commit 0 records
    strict_resp = client.post(
        f"/api/v1/hosted-zones/{zone_id}/records/import-bind",
        json={"content": bind_content, "dry_run": False, "skip_conflicts": False},
    )
    assert strict_resp.status_code == 409
    err_body = strict_resp.json()
    assert err_body["code"] == "BIND_IMPORT_CONFLICT"
    assert err_body["details"]["error_count"] == 1
    assert err_body["details"]["conflict_count"] == 0
    assert client.get(f"/api/v1/hosted-zones/{zone_id}").json()["record_count"] == 0

    # Permissive mode (skip_conflicts=True) commits the valid record and still reports parse errors
    permissive_resp = client.post(
        f"/api/v1/hosted-zones/{zone_id}/records/import-bind",
        json={"content": bind_content, "dry_run": False, "skip_conflicts": True},
    )
    assert permissive_resp.status_code == 200
    body = permissive_resp.json()
    assert body["imported_count"] == 1
    assert len(body["errors"]) == 1
    assert client.get(f"/api/v1/hosted-zones/{zone_id}").json()["record_count"] == 1
