from __future__ import annotations

import sqlite3
from typing import Any

from sqlalchemy import Engine


class SchemaMigrationError(RuntimeError):
    """Raised when an existing SQLite database cannot be safely migrated."""


_HOSTED_ZONES_NEW_DDL = """
CREATE TABLE hosted_zones__new (
    id VARCHAR(32) NOT NULL,
    owner_id VARCHAR(36) NOT NULL,
    name VARCHAR(255) NOT NULL,
    normalized_name VARCHAR(255) NOT NULL,
    zone_type VARCHAR(16) NOT NULL,
    comment TEXT NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_hosted_zones_owner_normalized_name UNIQUE (owner_id, normalized_name),
    CONSTRAINT ck_hosted_zones_type CHECK (zone_type IN ('public', 'private')),
    CONSTRAINT ck_hosted_zones_name_normalized CHECK (
        name = normalized_name AND is_valid_hosted_zone_fqdn(normalized_name) = 1
    ),
    FOREIGN KEY(owner_id) REFERENCES users (id) ON DELETE CASCADE
)
"""

_DNS_RECORDS_NEW_DDL = """
CREATE TABLE dns_records__new (
    id VARCHAR(36) NOT NULL,
    hosted_zone_id VARCHAR(32) NOT NULL,
    name VARCHAR(255) NOT NULL,
    normalized_name VARCHAR(255) NOT NULL,
    record_type VARCHAR(10) NOT NULL,
    ttl INTEGER NOT NULL,
    values_json TEXT NOT NULL,
    routing_policy VARCHAR(32) NOT NULL,
    comment TEXT NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_dns_records_zone_name_type UNIQUE (hosted_zone_id, normalized_name, record_type),
    CONSTRAINT ck_dns_records_type CHECK (
        record_type IN ('A', 'AAAA', 'CNAME', 'TXT', 'MX', 'NS', 'PTR', 'SRV', 'CAA')
    ),
    CONSTRAINT ck_dns_records_ttl_range CHECK (ttl >= 0 AND ttl <= 2147483647),
    CONSTRAINT ck_dns_records_name_normalized CHECK (
        name = normalized_name AND is_valid_dns_record_fqdn(normalized_name) = 1
    ),
    FOREIGN KEY(hosted_zone_id) REFERENCES hosted_zones (id) ON DELETE CASCADE
)
"""


def _get_table_ddl(cursor: sqlite3.Cursor, table_name: str) -> str | None:
    cursor.execute(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?",
        (table_name,),
    )
    row = cursor.fetchone()
    return str(row[0]) if row and row[0] is not None else None


def _preflight_validate_rows(
    cursor: sqlite3.Cursor,
    *,
    migrate_zones: bool,
    migrate_records: bool,
) -> None:
    """Fail fast with an actionable error if existing rows violate FQDN constraints."""
    if migrate_zones:
        cursor.execute(
            "SELECT id, name, normalized_name FROM hosted_zones "
            "WHERE name != normalized_name OR is_valid_hosted_zone_fqdn(normalized_name) != 1"
        )
        invalid_zones = cursor.fetchall()
        if invalid_zones:
            sample = ", ".join(f"{r[0]} ({r[1]!r}/{r[2]!r})" for r in invalid_zones[:5])
            raise SchemaMigrationError(
                f"Cannot migrate 'hosted_zones': found {len(invalid_zones)} invalid row(s) "
                f"failing FQDN validation (examples: {sample}). "
                "Fix or normalize the affected rows before restarting."
            )

    if migrate_records:
        cursor.execute(
            "SELECT id, name, normalized_name FROM dns_records "
            "WHERE name != normalized_name OR is_valid_dns_record_fqdn(normalized_name) != 1"
        )
        invalid_records = cursor.fetchall()
        if invalid_records:
            sample = ", ".join(f"{r[0]} ({r[1]!r}/{r[2]!r})" for r in invalid_records[:5])
            raise SchemaMigrationError(
                f"Cannot migrate 'dns_records': found {len(invalid_records)} invalid row(s) "
                f"failing FQDN validation (examples: {sample}). "
                "Fix or normalize the affected rows before restarting."
            )


def _rebuild_hosted_zones(cursor: sqlite3.Cursor) -> None:
    cursor.execute(_HOSTED_ZONES_NEW_DDL)
    cursor.execute(
        """
        INSERT INTO hosted_zones__new (
            id, owner_id, name, normalized_name, zone_type, comment, created_at, updated_at
        )
        SELECT
            id, owner_id, name, normalized_name, zone_type, comment, created_at, updated_at
        FROM hosted_zones
        """
    )
    cursor.execute("DROP TABLE hosted_zones")
    cursor.execute("ALTER TABLE hosted_zones__new RENAME TO hosted_zones")
    cursor.execute("CREATE INDEX IF NOT EXISTS ix_hosted_zones_owner_id ON hosted_zones (owner_id)")
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS ix_hosted_zones_owner_name "
        "ON hosted_zones (owner_id, normalized_name)"
    )


def _rebuild_dns_records(cursor: sqlite3.Cursor) -> None:
    cursor.execute(_DNS_RECORDS_NEW_DDL)
    cursor.execute(
        """
        INSERT INTO dns_records__new (
            id, hosted_zone_id, name, normalized_name, record_type, ttl,
            values_json, routing_policy, comment, created_at, updated_at
        )
        SELECT
            id, hosted_zone_id, name, normalized_name, record_type, ttl,
            values_json, routing_policy, comment, created_at, updated_at
        FROM dns_records
        """
    )
    cursor.execute("DROP TABLE dns_records")
    cursor.execute("ALTER TABLE dns_records__new RENAME TO dns_records")
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS ix_dns_records_hosted_zone_id ON dns_records (hosted_zone_id)"
    )
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS ix_dns_records_zone_type "
        "ON dns_records (hosted_zone_id, record_type)"
    )
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS ix_dns_records_zone_name "
        "ON dns_records (hosted_zone_id, normalized_name)"
    )


def migrate_sqlite_schema(engine: Engine) -> bool:
    """Idempotently migrate legacy SQLite tables to enforce FQDN CHECK constraints.

    Returns True if a migration was applied, or False if the schema was already current.
    Raises ``SchemaMigrationError`` without modifying data if existing rows are invalid
    or if foreign-key integrity checks fail.
    """
    if engine.dialect.name != "sqlite":
        return False

    raw_conn: Any = engine.raw_connection()
    try:
        dbapi_conn: sqlite3.Connection = raw_conn.driver_connection
        cursor = dbapi_conn.cursor()
        try:
            zones_ddl = _get_table_ddl(cursor, "hosted_zones")
            records_ddl = _get_table_ddl(cursor, "dns_records")

            migrate_zones = zones_ddl is not None and "is_valid_hosted_zone_fqdn" not in zones_ddl
            migrate_records = (
                records_ddl is not None and "is_valid_dns_record_fqdn" not in records_ddl
            )

            if not migrate_zones and not migrate_records:
                return False

            # Validate all existing rows before touching DDL.
            _preflight_validate_rows(
                cursor,
                migrate_zones=migrate_zones,
                migrate_records=migrate_records,
            )

            # Follow SQLite's documented table-rebuild sequence: disable FK enforcement
            # outside the transaction, rebuild atomically, run PRAGMA foreign_key_check,
            # commit, and always restore PRAGMA foreign_keys = ON.
            previous_isolation = dbapi_conn.isolation_level
            dbapi_conn.isolation_level = None
            try:
                cursor.execute("PRAGMA foreign_keys = OFF")
                cursor.execute("BEGIN IMMEDIATE")
                try:
                    if migrate_zones:
                        _rebuild_hosted_zones(cursor)
                    if migrate_records:
                        _rebuild_dns_records(cursor)

                    cursor.execute("PRAGMA foreign_key_check")
                    fk_violations = cursor.fetchall()
                    if fk_violations:
                        raise SchemaMigrationError(
                            f"Foreign key check failed during migration: {fk_violations[:5]}"
                        )
                    cursor.execute("COMMIT")
                except Exception:
                    cursor.execute("ROLLBACK")
                    raise
            finally:
                cursor.execute("PRAGMA foreign_keys = ON")
                dbapi_conn.isolation_level = previous_isolation

            return True
        finally:
            cursor.close()
    finally:
        raw_conn.close()
