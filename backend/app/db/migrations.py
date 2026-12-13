from __future__ import annotations

import json
import sqlite3
from typing import Any

from sqlalchemy import Engine

from app.core.domain import generate_hosted_zone_nameservers
from app.db.models import (
    DNS_RECORDS_CNAME_INSERT_TRIGGER_SQL,
    DNS_RECORDS_CNAME_UPDATE_TRIGGER_SQL,
)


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
    nameservers_json TEXT NOT NULL,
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
    CONSTRAINT ck_dns_records_values_json CHECK (
        is_valid_dns_values_json(values_json) = 1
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


def _trigger_exists(cursor: sqlite3.Cursor, trigger_name: str) -> bool:
    cursor.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = ?",
        (trigger_name,),
    )
    return cursor.fetchone() is not None


def _get_table_columns(cursor: sqlite3.Cursor, table_name: str) -> set[str]:
    cursor.execute(f"PRAGMA table_info({table_name})")
    return {str(row[1]) for row in cursor.fetchall()}


def _has_zones_missing_nameservers(cursor: sqlite3.Cursor) -> bool:
    cursor.execute(
        """
        SELECT 1
        FROM hosted_zones
        WHERE nameservers_json IS NULL
           OR TRIM(nameservers_json) = ''
           OR TRIM(nameservers_json) = '[]'
        LIMIT 1
        """
    )
    return cursor.fetchone() is not None


def _assess_migration_plan(
    cursor: sqlite3.Cursor,
) -> tuple[bool, bool, bool, bool, bool, bool]:
    """Inspect sqlite_master to determine which schema upgrades are required."""
    zones_ddl = _get_table_ddl(cursor, "hosted_zones")
    records_ddl = _get_table_ddl(cursor, "dns_records")

    has_zones = zones_ddl is not None
    zone_columns = _get_table_columns(cursor, "hosted_zones") if has_zones else set()
    has_nameservers_col = "nameservers_json" in zone_columns

    migrate_zones = has_zones and "is_valid_hosted_zone_fqdn" not in (zones_ddl or "")
    add_zone_nameservers_col = has_zones and not migrate_zones and not has_nameservers_col
    backfill_zone_nameservers = has_zones and (
        migrate_zones
        or add_zone_nameservers_col
        or (has_nameservers_col and _has_zones_missing_nameservers(cursor))
    )

    migrate_records = records_ddl is not None and (
        "is_valid_dns_record_fqdn" not in records_ddl
        or "is_valid_dns_values_json" not in records_ddl
    )
    install_cname_triggers = records_ddl is not None and (
        migrate_records
        or not _trigger_exists(cursor, "trg_dns_records_cname_insert")
        or not _trigger_exists(cursor, "trg_dns_records_cname_update")
    )
    return (
        migrate_zones,
        add_zone_nameservers_col,
        backfill_zone_nameservers,
        migrate_records,
        install_cname_triggers,
        has_zones,
    )


def _preflight_validate_rows(
    cursor: sqlite3.Cursor,
    *,
    migrate_zones: bool,
    migrate_records: bool,
) -> None:
    """Fail fast with an actionable error if existing rows violate table constraints."""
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

        cursor.execute(
            "SELECT id, values_json FROM dns_records "
            "WHERE is_valid_dns_values_json(values_json) != 1"
        )
        invalid_values = cursor.fetchall()
        if invalid_values:
            sample = ", ".join(f"{r[0]}" for r in invalid_values[:5])
            raise SchemaMigrationError(
                f"Cannot migrate 'dns_records': found {len(invalid_values)} row(s) with "
                f"corrupted values_json payload (record IDs: {sample}). "
                "Repair the affected rows before restarting."
            )


def _preflight_validate_cname_rules(cursor: sqlite3.Cursor) -> None:
    """Fail safely if existing rows violate CNAME apex or CNAME exclusivity rules."""
    cursor.execute(
        """
        SELECT r.id, r.normalized_name
        FROM dns_records r
        JOIN hosted_zones z ON z.id = r.hosted_zone_id
        WHERE r.record_type = 'CNAME' AND r.normalized_name = z.normalized_name
        """
    )
    apex_cnames = cursor.fetchall()
    if apex_cnames:
        sample = ", ".join(f"{r[0]} ({r[1]!r})" for r in apex_cnames[:5])
        raise SchemaMigrationError(
            f"Cannot apply CNAME triggers to 'dns_records': found {len(apex_cnames)} "
            f"CNAME record(s) at zone apex (examples: {sample})."
        )

    cursor.execute(
        """
        SELECT c.id, c.normalized_name
        FROM dns_records c
        JOIN dns_records other
          ON other.hosted_zone_id = c.hosted_zone_id
         AND other.normalized_name = c.normalized_name
         AND other.id != c.id
        WHERE c.record_type = 'CNAME'
        """
    )
    conflicts = cursor.fetchall()
    if conflicts:
        sample = ", ".join(f"{r[0]} ({r[1]!r})" for r in conflicts[:5])
        raise SchemaMigrationError(
            f"Cannot apply CNAME triggers to 'dns_records': found {len(conflicts)} "
            f"conflicting CNAME record(s) sharing an owner name (examples: {sample})."
        )


def _backfill_hosted_zone_nameservers(cursor: sqlite3.Cursor) -> None:
    """Populate deterministic Route 53-style nameservers for any hosted zone missing them."""
    cursor.execute(
        """
        SELECT id
        FROM hosted_zones
        WHERE nameservers_json IS NULL
           OR TRIM(nameservers_json) = ''
           OR TRIM(nameservers_json) = '[]'
        """
    )
    zone_ids = [str(row[0]) for row in cursor.fetchall()]
    for zone_id in zone_ids:
        payload = json.dumps(generate_hosted_zone_nameservers(zone_id))
        cursor.execute(
            "UPDATE hosted_zones SET nameservers_json = ? WHERE id = ?",
            (payload, zone_id),
        )


def _rebuild_hosted_zones(cursor: sqlite3.Cursor) -> None:
    existing_columns = _get_table_columns(cursor, "hosted_zones")
    has_nameservers_col = "nameservers_json" in existing_columns

    cursor.execute(_HOSTED_ZONES_NEW_DDL)
    if has_nameservers_col:
        cursor.execute(
            """
            INSERT INTO hosted_zones__new (
                id, owner_id, name, normalized_name, zone_type, comment,
                nameservers_json, created_at, updated_at
            )
            SELECT
                id, owner_id, name, normalized_name, zone_type, comment,
                COALESCE(NULLIF(TRIM(nameservers_json), ''), '[]'),
                created_at, updated_at
            FROM hosted_zones
            """
        )
    else:
        cursor.execute(
            """
            INSERT INTO hosted_zones__new (
                id, owner_id, name, normalized_name, zone_type, comment,
                nameservers_json, created_at, updated_at
            )
            SELECT
                id, owner_id, name, normalized_name, zone_type, comment,
                '[]', created_at, updated_at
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
    """Idempotently migrate legacy SQLite tables to enforce FQDN, JSON, and CNAME constraints.

    Acquires ``BEGIN IMMEDIATE`` before executing preflight validation so concurrent
    writers cannot insert conflicting rows between preflight checks and DDL/trigger
    application. Keeps ``PRAGMA foreign_keys`` toggles strictly outside the transaction.
    """
    if engine.dialect.name != "sqlite":
        return False

    raw_conn: Any = engine.raw_connection()
    try:
        dbapi_conn: sqlite3.Connection = raw_conn.driver_connection
        cursor = dbapi_conn.cursor()
        try:
            # Fast read-only check so already-migrated databases do not acquire write locks.
            (
                m_zones,
                m_add_ns,
                m_backfill_ns,
                m_records,
                m_triggers,
                _,
            ) = _assess_migration_plan(cursor)
            if (
                not m_zones
                and not m_add_ns
                and not m_backfill_ns
                and not m_records
                and not m_triggers
            ):
                return False

            # Ensure no implicit read transaction is open before toggling PRAGMA foreign_keys.
            if dbapi_conn.in_transaction:
                dbapi_conn.rollback()

            previous_isolation = dbapi_conn.isolation_level
            dbapi_conn.isolation_level = None
            try:
                cursor.execute("PRAGMA foreign_keys = OFF")
                cursor.execute("BEGIN IMMEDIATE")
                try:
                    # Re-assess under the write lock in case a concurrent startup just migrated.
                    (
                        migrate_zones,
                        add_zone_nameservers_col,
                        backfill_zone_nameservers,
                        migrate_records,
                        install_cname_triggers,
                        has_zones,
                    ) = _assess_migration_plan(cursor)
                    if (
                        not migrate_zones
                        and not add_zone_nameservers_col
                        and not backfill_zone_nameservers
                        and not migrate_records
                        and not install_cname_triggers
                    ):
                        cursor.execute("COMMIT")
                        return False

                    # Run all preflight validations while holding the BEGIN IMMEDIATE lock.
                    _preflight_validate_rows(
                        cursor,
                        migrate_zones=migrate_zones,
                        migrate_records=migrate_records,
                    )
                    if install_cname_triggers and has_zones:
                        _preflight_validate_cname_rules(cursor)

                    if migrate_zones:
                        _rebuild_hosted_zones(cursor)
                    elif add_zone_nameservers_col:
                        cursor.execute(
                            "ALTER TABLE hosted_zones "
                            "ADD COLUMN nameservers_json TEXT NOT NULL DEFAULT '[]'"
                        )
                    if backfill_zone_nameservers:
                        _backfill_hosted_zone_nameservers(cursor)
                    if migrate_records:
                        _rebuild_dns_records(cursor)
                    if install_cname_triggers:
                        cursor.execute(DNS_RECORDS_CNAME_INSERT_TRIGGER_SQL)
                        cursor.execute(DNS_RECORDS_CNAME_UPDATE_TRIGGER_SQL)

                    cursor.execute("PRAGMA foreign_key_check")
                    fk_violations = cursor.fetchall()
                    if fk_violations:
                        raise SchemaMigrationError(
                            f"Foreign key check failed during migration: {fk_violations[:5]}"
                        )
                    cursor.execute("COMMIT")
                except Exception:
                    if dbapi_conn.in_transaction:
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
