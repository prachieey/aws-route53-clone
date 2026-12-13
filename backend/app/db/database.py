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


def normalize_database_url(database_url: str) -> str:
    """Normalize PostgreSQL URLs to use the psycopg v3 SQLAlchemy driver."""
    stripped = database_url.strip()
    if stripped.startswith("postgres://"):
        return "postgresql+psycopg://" + stripped[len("postgres://") :]
    if stripped.startswith("postgresql://"):
        return "postgresql+psycopg://" + stripped[len("postgresql://") :]
    return stripped


def create_db_engine(database_url: str) -> Engine:
    """Create a SQLAlchemy engine for SQLite (local) or PostgreSQL (production)."""
    normalized_url = normalize_database_url(database_url)
    url = make_url(normalized_url)
    engine_kwargs: dict[str, Any] = {"future": True}

    if url.drivername.startswith("sqlite"):
        connect_args: dict[str, Any] = {"check_same_thread": False}
        engine_kwargs["connect_args"] = connect_args

        if url.database in (None, "", ":memory:"):
            engine_kwargs["poolclass"] = StaticPool
        else:
            db_path = Path(url.database)
            if not db_path.is_absolute():
                db_path = Path.cwd() / db_path
            db_path.parent.mkdir(parents=True, exist_ok=True)
    elif url.drivername.startswith("postgresql"):
        engine_kwargs["pool_pre_ping"] = True
        engine_kwargs["pool_recycle"] = 300

    engine = create_engine(normalized_url, **engine_kwargs)

    if url.drivername.startswith("sqlite"):
        event.listen(engine, "connect", _configure_sqlite_connection)

    return engine


def create_session_factory(engine: Engine) -> sessionmaker[Session]:
    """Create a configured SQLAlchemy session factory."""
    return sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def check_database_connection(session: Session) -> bool:
    """Execute a lightweight SQLite connectivity check."""
    result = session.execute(text("SELECT 1")).scalar_one()
    return result == 1
