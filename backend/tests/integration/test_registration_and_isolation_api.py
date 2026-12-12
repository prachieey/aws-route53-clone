from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import Settings
from app.db.models import User
from app.main import create_app
from app.repositories.session_repository import SessionRepository


def test_optional_demo_seeding_can_be_disabled(tmp_path: Path) -> None:
    db_file = tmp_path / "no_seed.db"
    settings = Settings(
        app_env="test",
        database_url=f"sqlite:///{db_file}",
        cors_origins="http://localhost:3000",
        pbkdf2_iterations=100_000,
        seed_demo_account=False,
        demo_user_email="demo@route53.local",
        demo_user_password="DemoPassword!123",
    )
    app = create_app(settings=settings)
    with TestClient(app) as test_client:
        login_res = test_client.post(
            "/api/v1/auth/login",
            json={"email": "demo@route53.local", "password": "DemoPassword!123"},
        )
        assert login_res.status_code == 401


def test_register_clean_account_and_cross_user_isolation(client: TestClient) -> None:
    # Register User A
    reg_a = client.post(
        "/api/v1/auth/register",
        json={
            "email": "alice@example.com",
            "full_name": "Alice Ops",
            "password": "StrongPassword!123",
        },
    )
    assert reg_a.status_code == 201
    user_a = reg_a.json()["user"]
    assert user_a["email"] == "alice@example.com"
    assert user_a["full_name"] == "Alice Ops"

    # Duplicate email returns 409
    dup_a = client.post(
        "/api/v1/auth/register",
        json={
            "email": "ALICE@example.com",
            "full_name": "Alice Duplicate",
            "password": "StrongPassword!123",
        },
    )
    assert dup_a.status_code == 409

    # New user starts with ZERO preloaded resources across every module
    assert client.get("/api/v1/hosted-zones").json()["total"] == 0
    assert client.get("/api/v1/traffic-policies").json()["total"] == 0
    assert client.get("/api/v1/health-checks").json()["total"] == 0
    assert client.get("/api/v1/resolver/endpoints").json()["total"] == 0
    assert client.get("/api/v1/resolver/rules").json()["total"] == 0
    assert client.get("/api/v1/profiles").json()["total"] == 0

    # User A creates one resource in each simulated module
    tp_a = client.post(
        "/api/v1/traffic-policies",
        json={"name": "alice-policy", "routing_type": "weighted"},
    ).json()
    hc_a = client.post(
        "/api/v1/health-checks",
        json={
            "name": "alice-hc",
            "protocol": "HTTPS",
            "endpoint": "alice.example.com",
            "port": 443,
            "path": "/health",
        },
    ).json()
    ep_a = client.post(
        "/api/v1/resolver/endpoints",
        json={"name": "alice-ep", "direction": "OUTBOUND", "vpc_id": "vpc-alice"},
    ).json()
    rule_a = client.post(
        "/api/v1/resolver/rules",
        json={
            "name": "alice-rule",
            "domain_name": "alice.internal",
            "resolver_endpoint_id": ep_a["id"],
        },
    ).json()
    prof_a = client.post(
        "/api/v1/profiles",
        json={"name": "alice-profile"},
    ).json()

    # Logout User A and Register User B
    assert client.post("/api/v1/auth/logout").status_code == 200
    reg_b = client.post(
        "/api/v1/auth/register",
        json={
            "email": "bob@example.com",
            "full_name": "Bob Dev",
            "password": "AnotherPassword!456",
        },
    )
    assert reg_b.status_code == 201

    # User B sees 0 of User A's resources
    assert client.get("/api/v1/traffic-policies").json()["total"] == 0
    assert client.get("/api/v1/health-checks").json()["total"] == 0
    assert client.get("/api/v1/health-checks/summary").json()["total"] == 0
    assert client.get("/api/v1/resolver/endpoints").json()["total"] == 0
    assert client.get("/api/v1/resolver/rules").json()["total"] == 0
    assert client.get("/api/v1/profiles").json()["total"] == 0

    # User B cannot GET, PATCH, or DELETE User A's resources
    assert client.get(f"/api/v1/traffic-policies/{tp_a['id']}").status_code == 404
    assert (
        client.patch(
            f"/api/v1/traffic-policies/{tp_a['id']}", json={"comment": "hijack"}
        ).status_code
        == 404
    )
    assert client.delete(f"/api/v1/traffic-policies/{tp_a['id']}").status_code == 404

    assert client.get(f"/api/v1/health-checks/{hc_a['id']}").status_code == 404
    assert (
        client.patch(
            f"/api/v1/health-checks/{hc_a['id']}", json={"status": "unhealthy"}
        ).status_code
        == 404
    )
    assert client.delete(f"/api/v1/health-checks/{hc_a['id']}").status_code == 404

    assert (
        client.patch(f"/api/v1/resolver/endpoints/{ep_a['id']}", json={"comment": "x"}).status_code
        == 404
    )
    assert client.delete(f"/api/v1/resolver/endpoints/{ep_a['id']}").status_code == 404
    assert (
        client.patch(f"/api/v1/resolver/rules/{rule_a['id']}", json={"comment": "x"}).status_code
        == 404
    )
    assert client.delete(f"/api/v1/resolver/rules/{rule_a['id']}").status_code == 404

    assert client.get(f"/api/v1/profiles/{prof_a['id']}").status_code == 404
    assert (
        client.post(
            f"/api/v1/profiles/{prof_a['id']}/associations",
            json={"resource_type": "VPC", "resource_id": "vpc-bob"},
        ).status_code
        == 404
    )
    assert client.delete(f"/api/v1/profiles/{prof_a['id']}").status_code == 404


def test_register_rolls_back_user_when_session_creation_fails(
    test_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app = create_app(settings=test_settings)

    def _fail_session_create(*_args: object, **_kwargs: object) -> None:
        raise SQLAlchemyError("simulated session insert failure")

    monkeypatch.setattr(SessionRepository, "create", _fail_session_create)

    with TestClient(app, raise_server_exceptions=False) as test_client:
        res = test_client.post(
            "/api/v1/auth/register",
            json={
                "email": "rollback.user@example.com",
                "full_name": "Rollback User",
                "password": "StrongPassword!123",
            },
        )
        assert res.status_code == 500

        with app.state.session_factory() as db:
            persisted = db.scalar(select(User).where(User.email == "rollback.user@example.com"))
            assert persisted is None


@pytest.mark.parametrize(
    "bad_email",
    [
        "plainaddress",
        "user@localhost",
        "user name@example.com",
        "user@exam ple.com",
        "a@b@c.com",
        ".leading@example.com",
        "trailing.@example.com",
        "double..dot@example.com",
        "user@.example.com",
        "user@example..com",
        "user@-example.com",
        "\u212a@example.com",
        f"{'a' * 65}@example.com",
        f"{'a' * 64}@{'b' * 62}.{'c' * 62}.{'d' * 60}.com",
    ],
)
def test_auth_rejects_malformed_emails(client: TestClient, bad_email: str) -> None:
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": bad_email,
            "full_name": "Invalid Email User",
            "password": "StrongPassword!123",
        },
    )
    assert reg_res.status_code == 422

    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": bad_email, "password": "StrongPassword!123"},
    )
    assert login_res.status_code == 422


@pytest.mark.parametrize(
    "good_email",
    [
        "valid.user+ops@example.com",
        "UPPER.ASCII@EXAMPLE.COM",
        "Admin_1@route53.local",
        "sub.user@dns.corp.internal",
        f"{'a' * 64}@example.com",
        f"{'a' * 64}@{'b' * 62}.{'c' * 62}.{'d' * 59}.com",
    ],
)
def test_auth_accepts_valid_emails(client: TestClient, good_email: str) -> None:
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": good_email,
            "full_name": "Valid User",
            "password": "StrongPassword!123",
        },
    )
    assert reg_res.status_code == 201
    assert reg_res.json()["user"]["email"] == good_email.lower()
    client.post("/api/v1/auth/logout")
