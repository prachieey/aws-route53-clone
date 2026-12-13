from __future__ import annotations

from pathlib import Path
from typing import Any

from sqlalchemy import Engine, create_engine, event, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.domain import (
    is_valid_dns_record_fqdn,
    is_valid_dns_values_json,
    is_valid_hosted_zone_fqdn,
)


class Base(DeclarativeBase):
    """Declarative base class for all SQLAlchemy ORM models."""


def _configure_sqlite_connection(dbapi_connection: Any, _connection_record: Any) -> None:
    dbapi_connection.create_function(
        "is_valid_hosted_zone_fqdn",
        1,
        is_valid_hosted_zone_fqdn,
        deterministic=True,
    )
    dbapi_connection.create_function(
        "is_valid_dns_record_fqdn",
        1,
        is_valid_dns_record_fqdn,
        deterministic=True,
    )
    dbapi_connection.create_function(
        "is_valid_dns_values_json",
        1,
        is_valid_dns_values_json,
        deterministic=True,
    )
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute("PRAGMA foreign_keys = ON")
        cursor.execute("PRAGMA journal_mode = WAL")
        cursor.execute("PRAGMA busy_timeout = 5000")
    finally:
        cursor.close()


def validate_sqlite_database_url(database_url: str) -> str:
    """Validate and return a SQLite SQLAlchemy database URL."""
    stripped = database_url.strip()
    if not stripped:
        raise ValueError(
            "DATABASE_URL must be a non-empty SQLite URL (e.g., sqlite:///./data/route53.db)."
        )
    try:
        url = make_url(stripped)
    except Exception as exc:
        raise ValueError(
            "DATABASE_URL must be a valid SQLite URL (e.g., sqlite:///./data/route53.db)."
        ) from exc
    if not url.drivername.startswith("sqlite"):
        raise ValueError(
            f"Unsupported database dialect '{url.drivername}'. "
            "This application requires SQLite (DATABASE_URL='sqlite:///...')."
        )
    return stripped


def create_db_engine(database_url: str) -> Engine:
    """Create a SQLAlchemy engine configured for SQLite persistence."""
    validated_url = validate_sqlite_database_url(database_url)
    url = make_url(validated_url)
    engine_kwargs: dict[str, Any] = {
        "future": True,
        "connect_args": {"check_same_thread": False},
    }

    if url.database in (None, "", ":memory:"):
        engine_kwargs["poolclass"] = StaticPool
    else:
        db_path = Path(url.database)
        if not db_path.is_absolute():
            db_path = Path.cwd() / db_path
        db_path.parent.mkdir(parents=True, exist_ok=True)

    engine = create_engine(validated_url, **engine_kwargs)
    event.listen(engine, "connect", _configure_sqlite_connection)
    return engine


def create_session_factory(engine: Engine) -> sessionmaker[Session]:
    """Create a configured SQLAlchemy session factory."""
    return sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def check_database_connection(session: Session) -> bool:
    """Execute a lightweight SQLite connectivity check."""
    try:
        result = session.execute(text("SELECT 1")).scalar_one()
        return result == 1
    except Exception:
        return False
