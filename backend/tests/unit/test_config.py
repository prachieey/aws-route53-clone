from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError
from sqlalchemy import text

from app.core.config import Settings
from app.core.domain import is_valid_dns_values_json
from app.db.database import create_db_engine, validate_sqlite_database_url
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


@pytest.mark.parametrize(
    "invalid_url",
    [
        "",
        "   ",
        "postgresql://user:pass@ep-demo.neon.tech/neondb?sslmode=require",
        "postgres://user:pass@localhost:5432/route53",
        "postgresql+psycopg://user:pass@localhost:5432/route53",
        "mysql+pymysql://user:pass@localhost:3306/route53",
    ],
)
def test_database_url_rejects_non_sqlite_schemes(invalid_url: str) -> None:
    with pytest.raises(ValidationError):
        Settings(database_url=invalid_url)
    with pytest.raises(ValueError):
        validate_sqlite_database_url(invalid_url)
    with pytest.raises(ValueError):
        create_db_engine(invalid_url)


def test_create_db_engine_configures_sqlite_pragmas_and_udfs(tmp_path: Path) -> None:
    db_file = tmp_path / "nested" / "route53.db"
    engine = create_db_engine(f"sqlite:///{db_file}")
    try:
        assert engine.dialect.name == "sqlite"
        assert db_file.parent.exists()
        with engine.connect() as conn:
            assert conn.execute(text("PRAGMA foreign_keys")).scalar_one() == 1
            assert str(conn.execute(text("PRAGMA journal_mode")).scalar_one()).lower() == "wal"
            assert (
                conn.execute(text("SELECT is_valid_hosted_zone_fqdn('example.com')")).scalar_one()
                == 1
            )
            assert (
                conn.execute(text("SELECT is_valid_dns_record_fqdn('*.example.com')")).scalar_one()
                == 1
            )
            assert (
                conn.execute(
                    text("""SELECT is_valid_dns_values_json('["1.2.3.4"]')""")
                ).scalar_one()
                == 1
            )
            assert (
                conn.execute(text("""SELECT is_valid_dns_values_json('[""]')""")).scalar_one() == 0
            )
    finally:
        engine.dispose()


def test_dns_values_json_rejects_whitespace_entries() -> None:
    assert is_valid_dns_values_json(json.dumps(["1.2.3.4"])) == 1
    assert is_valid_dns_values_json(json.dumps([""])) == 0
    assert is_valid_dns_values_json(json.dumps(["   \t\n  "])) == 0
    assert is_valid_dns_values_json(json.dumps(["1.2.3.4", "\u00a0\u3000"])) == 0
