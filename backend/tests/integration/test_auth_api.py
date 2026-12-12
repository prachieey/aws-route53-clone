from __future__ import annotations

import hashlib
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, select

from app.core import security as security_module
from app.core.config import Settings
from app.core.security import extract_pbkdf2_iterations, hash_password, hash_session_token
from app.db.models import User, UserSession, utc_now
from app.main import create_app


def _assert_utc_iso_timestamp(value: str) -> None:
    assert value.endswith("Z") or value.endswith("+00:00")
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    assert parsed.tzinfo == timezone.utc


def test_login_success_sets_httponly_cookie_and_hashes_session_token(
    client: TestClient,
    test_settings: Settings,
) -> None:
    response = client.post(
        "/api/v1/auth/login",
        json={"email": "DEMO@route53.local", "password": test_settings.demo_user_password},
    )
    assert response.status_code == 200

    body = response.json()
    assert body["user"]["email"] == "demo@route53.local"
    assert body["user"]["full_name"] == "Demo Admin"
    assert "password_hash" not in body["user"]
    assert "token_hash" not in body
    _assert_utc_iso_timestamp(body["user"]["created_at"])
    _assert_utc_iso_timestamp(body["expires_at"])

    set_cookie_header = response.headers.get("set-cookie", "")
    assert f"{test_settings.session_cookie_name}=" in set_cookie_header
    assert "HttpOnly" in set_cookie_header
    assert "samesite=lax" in set_cookie_header.lower()

    raw_cookie = client.cookies.get(test_settings.session_cookie_name)
    assert raw_cookie is not None

    with client.app.state.session_factory() as db:
        stored_session = db.scalar(select(UserSession))
        assert stored_session is not None
        assert stored_session.token_hash != raw_cookie
        assert stored_session.token_hash == hash_session_token(raw_cookie)


def test_production_login_enforces_secure_cookie_flag(tmp_path: Path) -> None:
    prod_settings = Settings(
        app_env="production",
        database_url=f"sqlite:///{tmp_path / 'prod.db'}",
        cookie_secure=False,
        pbkdf2_iterations=100_000,
        demo_user_email="prod@route53.local",
        demo_user_password="ProdPassword!123",
    )
    app = create_app(settings=prod_settings)
    with TestClient(app, base_url="https://testserver") as prod_client:
        response = prod_client.post(
            "/api/v1/auth/login",
            json={"email": "prod@route53.local", "password": "ProdPassword!123"},
        )
        assert response.status_code == 200
        set_cookie_header = response.headers.get("set-cookie", "")
        assert "Secure" in set_cookie_header
        assert "HttpOnly" in set_cookie_header


def test_login_invalid_credentials_returns_401(client: TestClient) -> None:
    wrong_pw = client.post(
        "/api/v1/auth/login",
        json={"email": "demo@route53.local", "password": "WrongPassword!"},
    )
    assert wrong_pw.status_code == 401
    assert wrong_pw.json()["code"] == "INVALID_CREDENTIALS"

    unknown_email = client.post(
        "/api/v1/auth/login",
        json={"email": "unknown@route53.local", "password": "DemoPassword!123"},
    )
    assert unknown_email.status_code == 401
    assert unknown_email.json()["code"] == "INVALID_CREDENTIALS"
    assert wrong_pw.json()["message"] == unknown_email.json()["message"]


def test_inactive_user_login_executes_password_verification(
    client: TestClient,
    test_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with client.app.state.session_factory() as db:
        user = db.scalar(select(User).where(User.email == "demo@route53.local"))
        assert user is not None
        user.is_active = False
        db.commit()

    real_verify = security_module.verify_password
    calls = {"count": 0}

    def tracked_verify(password: str, stored_hash: str) -> bool:
        calls["count"] += 1
        return real_verify(password, stored_hash)

    monkeypatch.setattr(security_module, "verify_password", tracked_verify)

    resp_valid_pw = client.post(
        "/api/v1/auth/login",
        json={"email": "demo@route53.local", "password": test_settings.demo_user_password},
    )
    assert resp_valid_pw.status_code == 401
    assert resp_valid_pw.json()["code"] == "INVALID_CREDENTIALS"
    assert resp_valid_pw.json()["message"] == "Invalid email or password."
    assert calls["count"] == 1

    resp_wrong_pw = client.post(
        "/api/v1/auth/login",
        json={"email": "demo@route53.local", "password": "WrongPassword!"},
    )
    assert resp_wrong_pw.status_code == 401
    assert resp_wrong_pw.json()["code"] == "INVALID_CREDENTIALS"
    assert calls["count"] == 2


def test_pbkdf2_iteration_drift_equalizes_work_and_upgrades_on_valid_login(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db_file = tmp_path / "drift.db"
    old_iterations = 100_000
    current_iterations = 250_000

    settings = Settings(
        app_env="test",
        database_url=f"sqlite:///{db_file}",
        pbkdf2_iterations=current_iterations,
        demo_user_email="current@route53.local",
        demo_user_password="CurrentPassword!1",
    )
    app = create_app(settings=settings)

    with TestClient(app) as drift_client:
        sub_min_salt = bytes.fromhex("22" * 16)
        sub_min_digest = hashlib.pbkdf2_hmac("sha256", b"SubMinPass!1", sub_min_salt, 10_000)
        sub_min_hash = f"pbkdf2_sha256$10000${sub_min_salt.hex()}${sub_min_digest.hex()}"

        with app.state.session_factory() as db:
            db.add_all(
                [
                    User(
                        email="submin-active@route53.local",
                        full_name="SubMin Active",
                        password_hash=sub_min_hash,
                        is_active=True,
                    ),
                    User(
                        email="submin-inactive@route53.local",
                        full_name="SubMin Inactive",
                        password_hash=sub_min_hash,
                        is_active=False,
                    ),
                    User(
                        email="legacy-active@route53.local",
                        full_name="Legacy Active",
                        password_hash=hash_password("LegacyPass!1", iterations=old_iterations),
                        is_active=True,
                    ),
                    User(
                        email="legacy-inactive@route53.local",
                        full_name="Legacy Inactive",
                        password_hash=hash_password("LegacyPass!2", iterations=old_iterations),
                        is_active=False,
                    ),
                    User(
                        email="higher-iter@route53.local",
                        full_name="Higher Iter User",
                        password_hash=hash_password("HigherPass!1", iterations=400_000),
                        is_active=True,
                    ),
                    User(
                        email="malformed-high@route53.local",
                        full_name="Malformed Hash User",
                        password_hash="pbkdf2_sha256$900000$not-hex$zz",
                        is_active=True,
                    ),
                    User(
                        email="overflow-iter@route53.local",
                        full_name="Overflow Iter User",
                        password_hash=f"pbkdf2_sha256${10**20}${'aa' * 16}${'bb' * 32}",
                        is_active=True,
                    ),
                    User(
                        email="short-salt@route53.local",
                        full_name="Short Salt User",
                        password_hash=f"pbkdf2_sha256$100000${'aa' * 15}${'bb' * 32}",
                        is_active=True,
                    ),
                ]
            )
            db.commit()

        real_pbkdf2 = hashlib.pbkdf2_hmac
        recorded: list[int] = []

        def tracking_pbkdf2(
            hash_name: str,
            password: bytes,
            salt: bytes,
            iterations: int,
            dklen: int | None = None,
        ) -> bytes:
            recorded.append(iterations)
            return real_pbkdf2(hash_name, password, salt, iterations, dklen)

        monkeypatch.setattr(hashlib, "pbkdf2_hmac", tracking_pbkdf2)

        # 1. Unknown user performs current_iterations.
        recorded.clear()
        resp = drift_client.post(
            "/api/v1/auth/login",
            json={"email": "missing@route53.local", "password": "AnyPassword!1"},
        )
        assert resp.status_code == 401
        assert sum(recorded) == current_iterations

        # 2. Existing user at current iteration count (wrong password) runs current_iterations.
        recorded.clear()
        resp = drift_client.post(
            "/api/v1/auth/login",
            json={"email": "current@route53.local", "password": "WrongPassword!"},
        )
        assert resp.status_code == 401
        assert sum(recorded) == current_iterations

        # 3. Existing user with older stored iteration count (wrong password) is equalized.
        recorded.clear()
        resp = drift_client.post(
            "/api/v1/auth/login",
            json={"email": "legacy-active@route53.local", "password": "WrongPassword!"},
        )
        assert resp.status_code == 401
        assert sum(recorded) == current_iterations

        # 4. Inactive user with older stored iteration count is equalized and NOT rehashed.
        recorded.clear()
        resp = drift_client.post(
            "/api/v1/auth/login",
            json={"email": "legacy-inactive@route53.local", "password": "LegacyPass!2"},
        )
        assert resp.status_code == 401
        assert sum(recorded) == current_iterations
        with app.state.session_factory() as db:
            inactive = db.scalar(select(User).where(User.email == "legacy-inactive@route53.local"))
            assert inactive is not None
            assert extract_pbkdf2_iterations(inactive.password_hash) == old_iterations

        # 5. Higher-iteration stored hash executes its full 400_000 iterations without weakening
        #    on both failed and valid logins, and remains unchanged after valid login.
        recorded.clear()
        resp = drift_client.post(
            "/api/v1/auth/login",
            json={"email": "higher-iter@route53.local", "password": "WrongPassword!"},
        )
        assert resp.status_code == 401
        assert recorded == [400_000]

        with app.state.session_factory() as db:
            higher_before = db.scalar(select(User).where(User.email == "higher-iter@route53.local"))
            assert higher_before is not None
            original_higher_hash = higher_before.password_hash

        recorded.clear()
        resp = drift_client.post(
            "/api/v1/auth/login",
            json={"email": "higher-iter@route53.local", "password": "HigherPass!1"},
        )
        assert resp.status_code == 200
        assert recorded == [400_000]
        with app.state.session_factory() as db:
            higher_after = db.scalar(select(User).where(User.email == "higher-iter@route53.local"))
            assert higher_after is not None
            assert higher_after.password_hash == original_higher_hash

        # 6. Malformed, overflow-iteration, and short-salt hashes return generic 401 (never 500)
        #    and execute bounded target dummy work.
        for bad_email in (
            "malformed-high@route53.local",
            "overflow-iter@route53.local",
            "short-salt@route53.local",
        ):
            recorded.clear()
            resp = drift_client.post(
                "/api/v1/auth/login",
                json={"email": bad_email, "password": "AnyPassword!"},
            )
            assert resp.status_code == 401
            assert resp.json()["code"] == "INVALID_CREDENTIALS"
            assert recorded == [current_iterations]

        # 7. Legacy hash below 100_000 iterations: wrong password fails without modifying hash,
        #    inactive user fails without modifying hash, valid password succeeds & auto-rehashes.
        recorded.clear()
        resp = drift_client.post(
            "/api/v1/auth/login",
            json={"email": "submin-active@route53.local", "password": "WrongPassword!"},
        )
        assert resp.status_code == 401
        assert recorded == [10_000, current_iterations - 10_000]
        with app.state.session_factory() as db:
            unchanged = db.scalar(select(User).where(User.email == "submin-active@route53.local"))
            assert unchanged is not None
            assert unchanged.password_hash == sub_min_hash

        recorded.clear()
        resp = drift_client.post(
            "/api/v1/auth/login",
            json={"email": "submin-inactive@route53.local", "password": "SubMinPass!1"},
        )
        assert resp.status_code == 401
        assert recorded == [10_000, current_iterations - 10_000]
        with app.state.session_factory() as db:
            inactive_sub = db.scalar(
                select(User).where(User.email == "submin-inactive@route53.local")
            )
            assert inactive_sub is not None
            assert inactive_sub.password_hash == sub_min_hash

        recorded.clear()
        resp = drift_client.post(
            "/api/v1/auth/login",
            json={"email": "submin-active@route53.local", "password": "SubMinPass!1"},
        )
        assert resp.status_code == 200
        assert recorded == [10_000, current_iterations - 10_000, current_iterations]
        with app.state.session_factory() as db:
            upgraded_sub = db.scalar(
                select(User).where(User.email == "submin-active@route53.local")
            )
            assert upgraded_sub is not None
            assert extract_pbkdf2_iterations(upgraded_sub.password_hash) == current_iterations

        # 8. Valid active login with old hash succeeds and transparently upgrades stored iterations.
        resp = drift_client.post(
            "/api/v1/auth/login",
            json={"email": "legacy-active@route53.local", "password": "LegacyPass!1"},
        )
        assert resp.status_code == 200
        with app.state.session_factory() as db:
            upgraded = db.scalar(select(User).where(User.email == "legacy-active@route53.local"))
            assert upgraded is not None
            assert extract_pbkdf2_iterations(upgraded.password_hash) == current_iterations


def test_me_requires_valid_session_and_persists_across_restart(tmp_path: Path) -> None:
    db_file = tmp_path / "persist_auth.db"
    settings = Settings(
        app_env="test",
        database_url=f"sqlite:///{db_file}",
        pbkdf2_iterations=100_000,
        demo_user_email="demo@route53.local",
        demo_user_password="DemoPassword!123",
        demo_user_name="Demo Admin",
    )

    app_one = create_app(settings=settings)
    with TestClient(app_one) as client_one:
        unauth_resp = client_one.get("/api/v1/auth/me")
        assert unauth_resp.status_code == 401
        assert unauth_resp.json()["code"] == "UNAUTHORIZED"

        login_resp = client_one.post(
            "/api/v1/auth/login",
            json={"email": "demo@route53.local", "password": "DemoPassword!123"},
        )
        assert login_resp.status_code == 200
        raw_token = client_one.cookies.get(settings.session_cookie_name)
        assert raw_token is not None

        me_resp = client_one.get("/api/v1/auth/me")
        assert me_resp.status_code == 200
        assert me_resp.json()["email"] == "demo@route53.local"
        assert "password_hash" not in me_resp.json()
        _assert_utc_iso_timestamp(me_resp.json()["created_at"])

    # Simulate server restart using the same SQLite database file and existing cookie.
    app_two = create_app(settings=settings)
    with TestClient(app_two) as client_two:
        client_two.cookies.set(settings.session_cookie_name, raw_token)
        me_after_restart = client_two.get("/api/v1/auth/me")
        assert me_after_restart.status_code == 200
        assert me_after_restart.json()["email"] == "demo@route53.local"
        _assert_utc_iso_timestamp(me_after_restart.json()["created_at"])


def test_expired_session_is_rejected_and_deleted(
    client: TestClient,
    test_settings: Settings,
) -> None:
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "demo@route53.local", "password": test_settings.demo_user_password},
    )
    assert login_resp.status_code == 200

    with client.app.state.session_factory() as db:
        stored_session = db.scalar(select(UserSession))
        assert stored_session is not None
        stored_session.expires_at = utc_now() - timedelta(minutes=1)
        db.commit()

    me_resp = client.get("/api/v1/auth/me")
    assert me_resp.status_code == 401
    assert me_resp.json()["code"] == "SESSION_EXPIRED"

    with client.app.state.session_factory() as db:
        assert db.scalar(select(UserSession)) is None


def test_unused_expired_sessions_are_cleaned_up_on_startup_and_logout(tmp_path: Path) -> None:
    db_file = tmp_path / "cleanup_sessions.db"
    settings = Settings(
        app_env="test",
        database_url=f"sqlite:///{db_file}",
        pbkdf2_iterations=100_000,
        demo_user_email="demo@route53.local",
        demo_user_password="DemoPassword!123",
    )

    app_one = create_app(settings=settings)
    with TestClient(app_one) as client_one:
        with app_one.state.session_factory() as db:
            user = db.scalar(select(User).where(User.email == "demo@route53.local"))
            assert user is not None
            db.add_all(
                [
                    UserSession(
                        user_id=user.id,
                        token_hash="1" * 64,
                        expires_at=utc_now() - timedelta(hours=2),
                    ),
                    UserSession(
                        user_id=user.id,
                        token_hash="2" * 64,
                        expires_at=utc_now() + timedelta(hours=2),
                    ),
                ]
            )
            db.commit()

        # Unauthenticated logout must NOT trigger a global expired-session delete.
        unauth_logout = client_one.post("/api/v1/auth/logout")
        assert unauth_logout.status_code == 200
        with app_one.state.session_factory() as db:
            hashes_after_unauth = {s.token_hash for s in db.scalars(select(UserSession)).all()}
            assert hashes_after_unauth == {"1" * 64, "2" * 64}

        # Authenticated logout revokes the current session and prunes unused expired sessions.
        login_resp = client_one.post(
            "/api/v1/auth/login",
            json={"email": "demo@route53.local", "password": "DemoPassword!123"},
        )
        assert login_resp.status_code == 200
        with app_one.state.session_factory() as db:
            db.add(
                UserSession(
                    user_id=user.id,
                    token_hash="4" * 64,
                    expires_at=utc_now() - timedelta(minutes=10),
                )
            )
            db.commit()

        logout_resp = client_one.post("/api/v1/auth/logout")
        assert logout_resp.status_code == 200

        with app_one.state.session_factory() as db:
            remaining = db.scalars(select(UserSession)).all()
            assert [s.token_hash for s in remaining] == ["2" * 64]

            # Add another stale expired session before simulating a restart.
            db.add(
                UserSession(
                    user_id=user.id,
                    token_hash="3" * 64,
                    expires_at=utc_now() - timedelta(minutes=5),
                )
            )
            db.commit()

    # App startup lifespan also prunes stale expired sessions.
    app_two = create_app(settings=settings)
    with TestClient(app_two), app_two.state.session_factory() as db:
        remaining_after_restart = db.scalars(select(UserSession)).all()
        assert [s.token_hash for s in remaining_after_restart] == ["2" * 64]


def test_logout_invalidates_server_session_and_clears_cookie(
    client: TestClient,
    test_settings: Settings,
) -> None:
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "demo@route53.local", "password": test_settings.demo_user_password},
    )
    assert login_resp.status_code == 200
    raw_token = client.cookies.get(test_settings.session_cookie_name)
    assert raw_token is not None

    logout_resp = client.post("/api/v1/auth/logout")
    assert logout_resp.status_code == 200
    assert logout_resp.json() == {"message": "Signed out successfully."}

    with client.app.state.session_factory() as db:
        assert db.scalar(select(UserSession)) is None

    # Replaying the old token after logout must fail.
    client.cookies.set(test_settings.session_cookie_name, raw_token)
    me_resp = client.get("/api/v1/auth/me")
    assert me_resp.status_code == 401
    assert me_resp.json()["code"] == "UNAUTHORIZED"


def test_invalid_cookie_logout_performs_no_database_writes(
    client: TestClient,
    test_settings: Settings,
) -> None:
    executed_sql: list[str] = []
    engine = client.app.state.engine

    def trace_sql(
        _conn: object,
        _cursor: object,
        statement: str,
        _parameters: object,
        _context: object,
        _executemany: bool,
    ) -> None:
        executed_sql.append(statement.strip().upper())

    event.listen(engine, "before_cursor_execute", trace_sql)
    try:
        client.cookies.set(test_settings.session_cookie_name, "nonexistent-bogus-token")
        resp = client.post("/api/v1/auth/logout")
        assert resp.status_code == 200
    finally:
        event.remove(engine, "before_cursor_execute", trace_sql)

    assert any(stmt.startswith("SELECT") for stmt in executed_sql)
    write_prefixes = ("INSERT", "UPDATE", "DELETE", "REPLACE", "COMMIT")
    assert not any(stmt.startswith(write_prefixes) for stmt in executed_sql)


def test_inactive_user_session_is_rejected_and_invalidated(
    client: TestClient,
    test_settings: Settings,
) -> None:
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "demo@route53.local", "password": test_settings.demo_user_password},
    )
    assert login_resp.status_code == 200
    raw_token = client.cookies.get(test_settings.session_cookie_name)
    assert raw_token is not None

    with client.app.state.session_factory() as db:
        user = db.scalar(select(User).where(User.email == "demo@route53.local"))
        assert user is not None
        user.is_active = False
        db.commit()

    me_resp = client.get("/api/v1/auth/me")
    assert me_resp.status_code == 401
    assert me_resp.json()["code"] == "UNAUTHORIZED"

    # Verify the session row was actually deleted from SQLite.
    with client.app.state.session_factory() as db:
        assert db.scalar(select(UserSession)) is None

        # Even if the account is later reactivated, the invalidated session must not work.
        user = db.scalar(select(User).where(User.email == "demo@route53.local"))
        assert user is not None
        user.is_active = True
        db.commit()

    client.cookies.set(test_settings.session_cookie_name, raw_token)
    me_after_reactivate = client.get("/api/v1/auth/me")
    assert me_after_reactivate.status_code == 401
    assert me_after_reactivate.json()["code"] == "UNAUTHORIZED"


def test_multi_session_slots_isolate_httponly_cookies_and_logout(
    client: TestClient,
    test_settings: Settings,
) -> None:
    """Two tab session slots maintain independent HttpOnly cookies and SQLite sessions."""
    slot_a = {"X-Session-Slot": "t_alpha1234"}
    slot_b = {"X-Session-Slot": "t_beta5678"}

    # Tab A logs in under slot A
    login_a = client.post(
        "/api/v1/auth/login",
        headers=slot_a,
        json={"email": "demo@route53.local", "password": test_settings.demo_user_password},
    )
    assert login_a.status_code == 200
    set_cookie_a = login_a.headers.get("set-cookie", "")
    assert f"{test_settings.session_cookie_name}_t_alpha1234=" in set_cookie_a
    assert "httponly" in set_cookie_a.lower()
    assert "samesite=lax" in set_cookie_a.lower()

    # Tab B (different slot) is NOT authenticated by Tab A's cookie
    me_b_before = client.get("/api/v1/auth/me", headers=slot_b)
    assert me_b_before.status_code == 401

    # Tab B logs in under slot B
    login_b = client.post(
        "/api/v1/auth/login",
        headers=slot_b,
        json={"email": "demo@route53.local", "password": test_settings.demo_user_password},
    )
    assert login_b.status_code == 200
    assert f"{test_settings.session_cookie_name}_t_beta5678=" in login_b.headers.get(
        "set-cookie", ""
    )

    # Both Tab A and Tab B are independently authenticated
    assert client.get("/api/v1/auth/me", headers=slot_a).status_code == 200
    assert client.get("/api/v1/auth/me", headers=slot_b).status_code == 200

    # Logging out Tab B revokes ONLY Tab B; Tab A remains authenticated
    logout_b = client.post("/api/v1/auth/logout", headers=slot_b)
    assert logout_b.status_code == 200
    assert client.get("/api/v1/auth/me", headers=slot_b).status_code == 401
    assert client.get("/api/v1/auth/me", headers=slot_a).status_code == 200

    # Malformed slot header safely falls back to the default session cookie (unauthenticated here)
    bad_slot_resp = client.get("/api/v1/auth/me", headers={"X-Session-Slot": "../evil;path=/"})
    assert bad_slot_resp.status_code == 401
