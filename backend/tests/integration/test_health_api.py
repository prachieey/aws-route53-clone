from __future__ import annotations

import asyncio

import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel
from sqlalchemy import text

from app import main as main_module
from app.core.config import Settings
from app.main import create_app


class SensitivePayload(BaseModel):
    password: int


def test_health_endpoint_returns_ok(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload == {
        "status": "ok",
        "service": "AWS Route 53 Clone API",
        "environment": "test",
        "database": "connected",
    }


def test_health_endpoint_returns_503_degraded_when_db_unavailable(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.api.v1 import health as health_module

    monkeypatch.setattr(health_module, "check_database_connection", lambda _db: False)
    response = client.get("/api/v1/health")
    assert response.status_code == 503
    assert response.json() == {
        "status": "degraded",
        "service": "AWS Route 53 Clone API",
        "environment": "test",
        "database": "unavailable",
    }


def test_sqlite_pragmas_enabled(client: TestClient) -> None:
    session_factory = client.app.state.session_factory
    with session_factory() as session:
        fk_enabled = session.execute(text("PRAGMA foreign_keys")).scalar_one()
        journal_mode = session.execute(text("PRAGMA journal_mode")).scalar_one()
    assert fk_enabled == 1
    assert str(journal_mode).lower() == "wal"


def test_validation_errors_do_not_expose_submitted_values(client: TestClient) -> None:
    @client.app.post("/api/v1/test-validation")
    def validate_sensitive_payload(payload: SensitivePayload) -> None:
        del payload

    sensitive_value = "test-password-must-not-leak"
    response = client.post(
        "/api/v1/test-validation",
        json={"password": sensitive_value},
    )

    assert response.status_code == 422
    assert response.json() == {
        "code": "VALIDATION_ERROR",
        "message": "Request validation failed.",
        "details": [
            {
                "loc": ["body", "password"],
                "msg": "Input should be a valid integer, unable to parse string as an integer",
                "type": "int_parsing",
            }
        ],
    }
    assert sensitive_value not in response.text


def test_lifespan_disposes_engine_on_normal_and_exceptional_exit(
    test_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app = create_app(settings=test_settings)
    dispose_calls = 0
    original_dispose = app.state.engine.dispose

    def tracked_dispose() -> None:
        nonlocal dispose_calls
        dispose_calls += 1
        original_dispose()

    monkeypatch.setattr(app.state.engine, "dispose", tracked_dispose)

    # Normal startup and shutdown
    with TestClient(app):
        assert dispose_calls == 0
    assert dispose_calls == 1

    # Exceptional exit inside lifespan context
    async def run_exceptional_lifespan() -> None:
        async with app.router.lifespan_context(app):
            raise RuntimeError("simulated runtime failure")

    with pytest.raises(RuntimeError, match="simulated runtime failure"):
        asyncio.run(run_exceptional_lifespan())
    assert dispose_calls == 2


def test_lifespan_disposes_engine_when_startup_raises(
    test_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app = create_app(settings=test_settings)
    dispose_calls = 0
    original_dispose = app.state.engine.dispose

    def tracked_dispose() -> None:
        nonlocal dispose_calls
        dispose_calls += 1
        original_dispose()

    def failing_migration(_engine: object) -> bool:
        raise RuntimeError("simulated startup migration error")

    monkeypatch.setattr(app.state.engine, "dispose", tracked_dispose)
    monkeypatch.setattr(main_module, "migrate_sqlite_schema", failing_migration)

    with pytest.raises(RuntimeError, match="simulated startup migration error"), TestClient(app):
        pass

    assert dispose_calls == 1
