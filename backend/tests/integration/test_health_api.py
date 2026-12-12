from __future__ import annotations

from fastapi.testclient import TestClient
from pydantic import BaseModel
from sqlalchemy import text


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
