from __future__ import annotations

import json
import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select, text
from sqlalchemy.exc import IntegrityError

from app.core.config import Settings
from app.core.domain import generate_hosted_zone_nameservers
from app.core.security import hash_password
from app.db import migrations as migrations_module
from app.db.database import create_db_engine
from app.db.migrations import SchemaMigrationError, migrate_sqlite_schema
from app.db.models import DnsRecord, HostedZone, User
from app.main import create_app


def _create_legacy_sqlite_db(db_path: Path) -> None:
    """Create a SQLite database matching the pre-UDF schema (without FQDN CHECK constraints)."""
    conn = sqlite3.connect(db_path)
    try:
        conn.executescript(
            """
            PRAGMA foreign_keys = ON;
            CREATE TABLE users (
                id VARCHAR(36) NOT NULL PRIMARY KEY,
                email VARCHAR(255) NOT NULL UNIQUE,
                full_name VARCHAR(120) NOT NULL,
                password_hash VARCHAR(255) NOT NULL,
                is_active BOOLEAN NOT NULL,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL
            );
            CREATE TABLE sessions (
                id VARCHAR(36) NOT NULL PRIMARY KEY,
                user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                token_hash VARCHAR(64) NOT NULL UNIQUE,
                expires_at DATETIME NOT NULL,
                created_at DATETIME NOT NULL
            );
            CREATE TABLE hosted_zones (
                id VARCHAR(32) NOT NULL PRIMARY KEY,
                owner_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                name VARCHAR(255) NOT NULL,
                normalized_name VARCHAR(255) NOT NULL,
                zone_type VARCHAR(16) NOT NULL CHECK (zone_type IN ('public', 'private')),
                comment TEXT NOT NULL,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL,
                CONSTRAINT uq_hosted_zones_owner_normalized_name
                    UNIQUE (owner_id, normalized_name)
            );
            CREATE TABLE dns_records (
                id VARCHAR(36) NOT NULL PRIMARY KEY,
                hosted_zone_id VARCHAR(32) NOT NULL
                    REFERENCES hosted_zones(id) ON DELETE CASCADE,
                name VARCHAR(255) NOT NULL,
                normalized_name VARCHAR(255) NOT NULL,
                record_type VARCHAR(10) NOT NULL CHECK (
                    record_type IN ('A', 'AAAA', 'CNAME', 'TXT', 'MX', 'NS', 'PTR', 'SRV', 'CAA')
                ),
                ttl INTEGER NOT NULL CHECK (ttl >= 0 AND ttl <= 2147483647),
                values_json TEXT NOT NULL,
                routing_policy VARCHAR(32) NOT NULL,
                comment TEXT NOT NULL,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL,
                CONSTRAINT uq_dns_records_zone_name_type
                    UNIQUE (hosted_zone_id, normalized_name, record_type)
            );
            """
        )
        conn.commit()
    finally:
        conn.close()


def test_legacy_sqlite_database_migrates_safely_and_enforces_fqdn_checks(tmp_path: Path) -> None:
    db_file = tmp_path / "legacy_valid.db"
    _create_legacy_sqlite_db(db_file)

    pw_hash = hash_password("LegacyAdmin!1", iterations=100_000)
    conn = sqlite3.connect(db_file)
    try:
        conn.execute(
            """
            INSERT INTO users (id, email, full_name, password_hash, is_active,
                               created_at, updated_at)
            VALUES ('user-1', 'legacy@example.com', 'Legacy Owner', ?, 1,
                    '2026-01-01 00:00:00', '2026-01-01 00:00:00')
            """,
            (pw_hash,),
        )
        conn.execute(
            """
            INSERT INTO hosted_zones (id, owner_id, name, normalized_name, zone_type,
                                      comment, created_at, updated_at)
            VALUES ('ZLEGACY0000000001', 'user-1', 'example.com', 'example.com', 'public',
                    'Existing zone', '2026-01-01 00:00:00', '2026-01-01 00:00:00')
            """
        )
        conn.execute(
            """
            INSERT INTO dns_records (id, hosted_zone_id, name, normalized_name, record_type,
                                     ttl, values_json, routing_policy, comment,
                                     created_at, updated_at)
            VALUES ('rec-1', 'ZLEGACY0000000001', '*.example.com', '*.example.com', 'A',
                    300, ?, 'simple', 'Wildcard A',
                    '2026-01-01 00:00:00', '2026-01-01 00:00:00')
            """,
            (json.dumps(["203.0.113.10"]),),
        )
        conn.commit()
    finally:
        conn.close()

    settings = Settings(
        app_env="test",
        database_url=f"sqlite:///{db_file}",
        pbkdf2_iterations=100_000,
        demo_user_email="demo@route53.local",
        demo_user_password="",
    )
    app = create_app(settings=settings)
    with TestClient(app):
        engine = app.state.engine

        # Second migration call must be an idempotent no-op.
        assert migrate_sqlite_schema(engine) is False

        # Existing valid rows and relationships must be preserved.
        with app.state.session_factory() as db:
            zone = db.get(HostedZone, "ZLEGACY0000000001")
            record = db.get(DnsRecord, "rec-1")
            assert zone is not None
            assert zone.name == "example.com"
            assert zone.comment == "Existing zone"
            assert json.loads(zone.nameservers_json) == generate_hosted_zone_nameservers(
                "ZLEGACY0000000001"
            )
            assert record is not None
            assert record.name == "*.example.com"

            # New CHECK constraints must reject malformed matching values on raw SQL UPDATE.
            with pytest.raises(IntegrityError):
                db.execute(
                    text(
                        "UPDATE hosted_zones SET name = 'bad domain.com', "
                        "normalized_name = 'bad domain.com' WHERE id = 'ZLEGACY0000000001'"
                    )
                )
                db.commit()
            db.rollback()

            with pytest.raises(IntegrityError):
                db.execute(
                    text(
                        "UPDATE dns_records SET name = 'bad domain.com', "
                        "normalized_name = 'bad domain.com' WHERE id = 'rec-1'"
                    )
                )
                db.commit()
            db.rollback()

            # Indexes and ON DELETE CASCADE foreign keys must remain intact.
            index_names = {
                row[1] for row in db.execute(text("PRAGMA index_list('hosted_zones')")).fetchall()
            }
            assert "ix_hosted_zones_owner_id" in index_names
            assert "ix_hosted_zones_owner_name" in index_names

            db.execute(delete(User).where(User.id == "user-1"))
            db.commit()
            assert db.scalars(select(HostedZone)).all() == []
            assert db.scalars(select(DnsRecord)).all() == []


def test_migration_fails_safely_on_invalid_existing_rows_without_mutating_data(
    tmp_path: Path,
) -> None:
    db_file = tmp_path / "legacy_invalid.db"
    _create_legacy_sqlite_db(db_file)

    pw_hash = hash_password("LegacyAdmin!1", iterations=100_000)
    conn = sqlite3.connect(db_file)
    try:
        conn.execute(
            """
            INSERT INTO users (id, email, full_name, password_hash, is_active,
                               created_at, updated_at)
            VALUES ('user-1', 'legacy@example.com', 'Legacy Owner', ?, 1,
                    '2026-01-01 00:00:00', '2026-01-01 00:00:00')
            """,
            (pw_hash,),
        )
        conn.execute(
            """
            INSERT INTO hosted_zones (id, owner_id, name, normalized_name, zone_type,
                                      comment, created_at, updated_at)
            VALUES ('ZBAD0000000000001', 'user-1', 'bad domain.com', 'bad domain.com', 'public',
                    'Invalid legacy row', '2026-01-01 00:00:00', '2026-01-01 00:00:00')
            """
        )
        conn.commit()
    finally:
        conn.close()

    engine = create_db_engine(f"sqlite:///{db_file}")
    try:
        with pytest.raises(SchemaMigrationError, match="Cannot migrate 'hosted_zones'"):
            migrate_sqlite_schema(engine)
    finally:
        engine.dispose()

    # Original row must remain untouched (neither silently deleted nor corrupted).
    verify_conn = sqlite3.connect(db_file)
    try:
        row = verify_conn.execute(
            "SELECT id, name, normalized_name FROM hosted_zones WHERE id = 'ZBAD0000000000001'"
        ).fetchone()
        assert row == ("ZBAD0000000000001", "bad domain.com", "bad domain.com")
    finally:
        verify_conn.close()


def test_migration_handles_only_hosted_zones_or_only_dns_records_needing_upgrade(
    tmp_path: Path,
) -> None:
    pw_hash = hash_password("PartialMigrate!1", iterations=100_000)
    values_json = json.dumps(["203.0.113.42"])

    # Scenario A: only hosted_zones is legacy (dns_records already has UDF CHECK).
    db_a = tmp_path / "only_zones.db"
    engine_a = create_db_engine(f"sqlite:///{db_a}")
    try:
        with engine_a.begin() as conn:
            conn.execute(
                text(
                    "CREATE TABLE users (id VARCHAR(36) PRIMARY KEY, email VARCHAR(255) UNIQUE, "
                    "full_name VARCHAR(120), password_hash VARCHAR(255), is_active BOOLEAN, "
                    "created_at DATETIME, updated_at DATETIME)"
                )
            )
            conn.execute(
                text(
                    "CREATE TABLE hosted_zones (id VARCHAR(32) PRIMARY KEY, "
                    "owner_id VARCHAR(36) REFERENCES users(id) ON DELETE CASCADE, "
                    "name VARCHAR(255), normalized_name VARCHAR(255), zone_type VARCHAR(16), "
                    "comment TEXT, created_at DATETIME, updated_at DATETIME)"
                )
            )
            conn.execute(
                text(
                    "CREATE TABLE dns_records (id VARCHAR(36) PRIMARY KEY, "
                    "hosted_zone_id VARCHAR(32) REFERENCES hosted_zones(id) ON DELETE CASCADE, "
                    "name VARCHAR(255), normalized_name VARCHAR(255), record_type VARCHAR(10), "
                    "ttl INTEGER, values_json TEXT, routing_policy VARCHAR(32), comment TEXT, "
                    "created_at DATETIME, updated_at DATETIME, "
                    "CHECK (name = normalized_name AND "
                    "is_valid_dns_record_fqdn(normalized_name) = 1))"
                )
            )
            conn.execute(
                text(
                    "INSERT INTO users VALUES ('u-a', 'a@example.com', 'User A', :pw, 1, "
                    "'2026-01-01 00:00:00', '2026-01-01 00:00:00')"
                ),
                {"pw": pw_hash},
            )
            conn.execute(
                text(
                    "INSERT INTO hosted_zones VALUES ('ZONLYZONES0000001', 'u-a', 'a.example.com', "
                    "'a.example.com', 'public', 'Zone A', "
                    "'2026-01-01 00:00:00', '2026-01-01 00:00:00')"
                )
            )
            conn.execute(
                text(
                    "INSERT INTO dns_records VALUES ('rec-a', 'ZONLYZONES0000001', "
                    "'api.a.example.com', 'api.a.example.com', 'A', 300, :vals, 'simple', "
                    "'Rec A', '2026-01-01 00:00:00', '2026-01-01 00:00:00')"
                ),
                {"vals": values_json},
            )

        assert migrate_sqlite_schema(engine_a) is True
        assert migrate_sqlite_schema(engine_a) is False

        with engine_a.connect() as conn:
            ddl = conn.execute(
                text("SELECT sql FROM sqlite_master WHERE type='table' AND name='hosted_zones'")
            ).scalar_one()
            assert "is_valid_hosted_zone_fqdn" in ddl

            zone_row = conn.execute(
                text("SELECT id, owner_id, name, comment FROM hosted_zones")
            ).fetchone()
            rec_row = conn.execute(
                text("SELECT id, hosted_zone_id, name FROM dns_records")
            ).fetchone()
            assert zone_row == ("ZONLYZONES0000001", "u-a", "a.example.com", "Zone A")
            assert rec_row == ("rec-a", "ZONLYZONES0000001", "api.a.example.com")

            index_names = {
                row[1] for row in conn.execute(text("PRAGMA index_list('hosted_zones')")).fetchall()
            }
            assert "ix_hosted_zones_owner_id" in index_names
            assert "ix_hosted_zones_owner_name" in index_names

            fk_targets = {
                row[2]
                for row in conn.execute(text("PRAGMA foreign_key_list('hosted_zones')")).fetchall()
            }
            assert "users" in fk_targets

        with pytest.raises(IntegrityError), engine_a.begin() as conn:
            conn.execute(
                text(
                    "UPDATE hosted_zones SET name = 'bad domain.com', "
                    "normalized_name = 'bad domain.com' WHERE id = 'ZONLYZONES0000001'"
                )
            )

        with engine_a.begin() as conn:
            conn.execute(text("DELETE FROM users WHERE id = 'u-a'"))
        with engine_a.connect() as conn:
            assert conn.execute(text("SELECT COUNT(*) FROM hosted_zones")).scalar_one() == 0
            assert conn.execute(text("SELECT COUNT(*) FROM dns_records")).scalar_one() == 0
    finally:
        engine_a.dispose()

    # Scenario B: only dns_records is legacy (hosted_zones already has UDF CHECK).
    db_b = tmp_path / "only_records.db"
    engine_b = create_db_engine(f"sqlite:///{db_b}")
    try:
        with engine_b.begin() as conn:
            conn.execute(
                text(
                    "CREATE TABLE users (id VARCHAR(36) PRIMARY KEY, email VARCHAR(255) UNIQUE, "
                    "full_name VARCHAR(120), password_hash VARCHAR(255), is_active BOOLEAN, "
                    "created_at DATETIME, updated_at DATETIME)"
                )
            )
            conn.execute(
                text(
                    "CREATE TABLE hosted_zones (id VARCHAR(32) PRIMARY KEY, "
                    "owner_id VARCHAR(36) REFERENCES users(id) ON DELETE CASCADE, "
                    "name VARCHAR(255), normalized_name VARCHAR(255), zone_type VARCHAR(16), "
                    "comment TEXT, created_at DATETIME, updated_at DATETIME, "
                    "CHECK (name = normalized_name AND "
                    "is_valid_hosted_zone_fqdn(normalized_name) = 1))"
                )
            )
            conn.execute(
                text(
                    "CREATE TABLE dns_records (id VARCHAR(36) PRIMARY KEY, "
                    "hosted_zone_id VARCHAR(32) REFERENCES hosted_zones(id) ON DELETE CASCADE, "
                    "name VARCHAR(255), normalized_name VARCHAR(255), record_type VARCHAR(10), "
                    "ttl INTEGER, values_json TEXT, routing_policy VARCHAR(32), comment TEXT, "
                    "created_at DATETIME, updated_at DATETIME)"
                )
            )
            conn.execute(
                text(
                    "INSERT INTO users VALUES ('u-b', 'b@example.com', 'User B', :pw, 1, "
                    "'2026-01-01 00:00:00', '2026-01-01 00:00:00')"
                ),
                {"pw": pw_hash},
            )
            conn.execute(
                text(
                    "INSERT INTO hosted_zones VALUES ('ZONLYRECS00000001', 'u-b', 'b.example.com', "
                    "'b.example.com', 'private', 'Zone B', "
                    "'2026-01-01 00:00:00', '2026-01-01 00:00:00')"
                )
            )
            conn.execute(
                text(
                    "INSERT INTO dns_records VALUES ('rec-b', 'ZONLYRECS00000001', "
                    "'_sip._tcp.b.example.com', '_sip._tcp.b.example.com', 'SRV', 300, :vals, "
                    "'simple', 'Rec B', '2026-01-01 00:00:00', '2026-01-01 00:00:00')"
                ),
                {"vals": json.dumps(["10 5 5060 sip.b.example.com."])},
            )

        assert migrate_sqlite_schema(engine_b) is True
        assert migrate_sqlite_schema(engine_b) is False

        with engine_b.connect() as conn:
            ddl = conn.execute(
                text("SELECT sql FROM sqlite_master WHERE type='table' AND name='dns_records'")
            ).scalar_one()
            assert "is_valid_dns_record_fqdn" in ddl

            zone_row = conn.execute(text("SELECT id, owner_id, name FROM hosted_zones")).fetchone()
            rec_row = conn.execute(
                text("SELECT id, hosted_zone_id, name, record_type FROM dns_records")
            ).fetchone()
            assert zone_row == ("ZONLYRECS00000001", "u-b", "b.example.com")
            assert rec_row == ("rec-b", "ZONLYRECS00000001", "_sip._tcp.b.example.com", "SRV")

            index_names = {
                row[1] for row in conn.execute(text("PRAGMA index_list('dns_records')")).fetchall()
            }
            assert "ix_dns_records_hosted_zone_id" in index_names
            assert "ix_dns_records_zone_type" in index_names
            assert "ix_dns_records_zone_name" in index_names

            fk_targets = {
                row[2]
                for row in conn.execute(text("PRAGMA foreign_key_list('dns_records')")).fetchall()
            }
            assert "hosted_zones" in fk_targets

        with pytest.raises(IntegrityError), engine_b.begin() as conn:
            conn.execute(
                text(
                    "UPDATE dns_records SET name = 'bad domain.com', "
                    "normalized_name = 'bad domain.com' WHERE id = 'rec-b'"
                )
            )

        with engine_b.begin() as conn:
            conn.execute(text("DELETE FROM hosted_zones WHERE id = 'ZONLYRECS00000001'"))
        with engine_b.connect() as conn:
            assert conn.execute(text("SELECT COUNT(*) FROM dns_records")).scalar_one() == 0
    finally:
        engine_b.dispose()


def test_migration_rolls_back_and_restores_foreign_keys_on_transactional_error(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db_file = tmp_path / "rollback_migration.db"
    _create_legacy_sqlite_db(db_file)

    def boom(_cursor: sqlite3.Cursor) -> None:
        raise RuntimeError("Simulated mid-migration failure")

    monkeypatch.setattr(migrations_module, "_rebuild_dns_records", boom)

    engine = create_db_engine(f"sqlite:///{db_file}")
    try:
        with pytest.raises(RuntimeError, match="Simulated mid-migration failure"):
            migrate_sqlite_schema(engine)

        # Verify hosted_zones rebuild was rolled back atomically and foreign_keys is restored.
        with engine.connect() as conn:
            fk_status = conn.execute(text("PRAGMA foreign_keys")).scalar_one()
            assert fk_status == 1
            zones_ddl = conn.execute(
                text("SELECT sql FROM sqlite_master WHERE type='table' AND name='hosted_zones'")
            ).scalar_one()
            assert "is_valid_hosted_zone_fqdn" not in zones_ddl
    finally:
        engine.dispose()


def test_modern_db_without_nameservers_column_migrates_and_backfills_idempotently(
    tmp_path: Path,
) -> None:
    """Databases with FQDN CHECK constraints but no nameservers_json column add & backfill it."""
    db_file = tmp_path / "pre_nameservers.db"
    engine = create_db_engine(f"sqlite:///{db_file}")
    pw_hash = hash_password("ModernAdmin!1", iterations=100_000)

    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    """
                    CREATE TABLE users (
                        id VARCHAR(36) NOT NULL PRIMARY KEY,
                        email VARCHAR(255) NOT NULL UNIQUE,
                        full_name VARCHAR(120) NOT NULL,
                        password_hash VARCHAR(255) NOT NULL,
                        is_active BOOLEAN NOT NULL,
                        created_at DATETIME NOT NULL,
                        updated_at DATETIME NOT NULL
                    )
                    """
                )
            )
            conn.execute(
                text(
                    """
                    CREATE TABLE hosted_zones (
                        id VARCHAR(32) NOT NULL PRIMARY KEY,
                        owner_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                        name VARCHAR(255) NOT NULL,
                        normalized_name VARCHAR(255) NOT NULL,
                        zone_type VARCHAR(16) NOT NULL CHECK (zone_type IN ('public', 'private')),
                        comment TEXT NOT NULL,
                        created_at DATETIME NOT NULL,
                        updated_at DATETIME NOT NULL,
                        CONSTRAINT uq_hosted_zones_owner_normalized_name
                            UNIQUE (owner_id, normalized_name),
                        CONSTRAINT ck_hosted_zones_name_normalized CHECK (
                            name = normalized_name
                            AND is_valid_hosted_zone_fqdn(normalized_name) = 1
                        )
                    )
                    """
                )
            )
            conn.execute(
                text(
                    """
                    INSERT INTO users (id, email, full_name, password_hash, is_active,
                                       created_at, updated_at)
                    VALUES ('u-1', 'owner@example.com', 'Owner', :pw, 1,
                            '2026-01-01 00:00:00', '2026-01-01 00:00:00')
                    """
                ),
                {"pw": pw_hash},
            )
            conn.execute(
                text(
                    """
                    INSERT INTO hosted_zones (id, owner_id, name, normalized_name, zone_type,
                                              comment, created_at, updated_at)
                    VALUES ('ZPREEXIST00000001', 'u-1', 'existing.example.com',
                            'existing.example.com', 'public', 'Keep me intact',
                            '2026-01-01 00:00:00', '2026-01-01 00:00:00')
                    """
                )
            )

        assert migrate_sqlite_schema(engine) is True
        # Second run must be a strict idempotent no-op
        assert migrate_sqlite_schema(engine) is False

        with engine.connect() as conn:
            row = conn.execute(
                text(
                    "SELECT name, comment, nameservers_json "
                    "FROM hosted_zones WHERE id = 'ZPREEXIST00000001'"
                )
            ).one()
            assert row[0] == "existing.example.com"
            assert row[1] == "Keep me intact"
            assert json.loads(row[2]) == generate_hosted_zone_nameservers("ZPREEXIST00000001")
    finally:
        engine.dispose()
