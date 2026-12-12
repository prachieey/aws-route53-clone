from __future__ import annotations

from pathlib import Path

import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.main import create_app


@pytest.mark.parametrize(
    "invalid_origins",
    [
        "*",
        "http://localhost:3000, *",
        "https://*.example.com",
        "   ",
        ",,",
    ],
)
def test_cors_origins_rejects_wildcards_and_empty_values(invalid_origins: str) -> None:
    with pytest.raises(ValidationError):
        Settings(cors_origins=invalid_origins)


def test_cors_origins_accepts_explicit_origins() -> None:
    settings = Settings(cors_origins="http://localhost:3000, https://console.example.com")
    assert settings.cors_origin_list == [
        "http://localhost:3000",
        "https://console.example.com",
    ]


def test_create_app_rejects_wildcard_cors_at_startup(tmp_path: Path) -> None:
    bypassed = Settings.model_construct(
        app_name="Test",
        app_env="test",
        api_v1_prefix="/api/v1",
        database_url=f"sqlite:///{tmp_path / 'cors.db'}",
        cors_origins="*",
        session_cookie_name="route53_session",
        session_ttl_hours=24,
        cookie_secure=False,
        pbkdf2_iterations=100_000,
        demo_user_email="admin@route53.local",
        demo_user_password="",
        demo_user_name="Admin",
    )
    with pytest.raises(ValueError, match="Wildcard or empty CORS_ORIGINS"):
        create_app(settings=bypassed)
