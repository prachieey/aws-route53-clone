from __future__ import annotations

import json
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from sqlalchemy import Connection, Engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError

from app.db.database import Base, create_db_engine, normalize_database_url
from app.db.postgres_schema import (
    PYTHON_WHITESPACE_CODEPOINTS,
    ensure_postgres_cname_trigger,
    ensure_postgres_validation_functions,
)

TEST_POSTGRES_URL = os.getenv("TEST_POSTGRES_URL", "").strip()

pytestmark = pytest.mark.skipif(
    not TEST_POSTGRES_URL,
    reason="Set TEST_POSTGRES_URL to run live PostgreSQL validation and trigger integration tests.",
)


def _is_truthy_env(value: str | None) -> bool:
    return (value or "").strip().lower() in {"1", "true", "yes"}


def _get_postgres_locale_info(conn: Connection) -> str:
    """Return PostgreSQL LC_CTYPE and LC_COLLATE settings for test diagnostics."""
    lc_ctype = conn.execute(text("SHOW lc_ctype")).scalar_one()
    lc_collate = conn.execute(text("SHOW lc_collate")).scalar_one()
    return f"lc_ctype={lc_ctype!r}, lc_collate={lc_collate!r}"


def validate_disposable_test_postgres_url(
    test_url: str,
    *,
    database_url: str | None = None,
    app_env: str | None = None,
    is_disposable_confirmed: bool = False,
) -> str:
    """Enforce that live PostgreSQL tests only run against a dedicated disposable test database."""
    if (app_env or "").strip().lower() == "production":
        raise RuntimeError(
            "Refusing to run live PostgreSQL integration tests when APP_ENV=production."
        )

    if not is_disposable_confirmed:
        raise RuntimeError(
            "Refusing to run live PostgreSQL integration tests without explicit disposable "
            "database confirmation. Use a dedicated disposable PostgreSQL test database "
            "(for example, a separate Neon test branch/database) and set "
            "TEST_POSTGRES_IS_DISPOSABLE=1."
        )

    normalized_test_url = normalize_database_url(test_url)
    if not normalized_test_url:
        raise RuntimeError("TEST_POSTGRES_URL must not be empty.")

    parsed_test = make_url(normalized_test_url)
    if not parsed_test.drivername.startswith("postgresql"):
        raise RuntimeError("TEST_POSTGRES_URL must be a PostgreSQL connection URL.")

    db_name = (parsed_test.database or "").strip()
    if not db_name or "test" not in db_name.lower():
        raise RuntimeError(
            "TEST_POSTGRES_URL must target a dedicated test database whose name contains "
            "'test' (for example, 'route53_test' or 'neondb_test') to prevent accidental "
            "writes against a production database."
        )

    if database_url and database_url.strip():
        parsed_primary = make_url(normalize_database_url(database_url))
        if parsed_primary.drivername.startswith("postgresql"):
            test_target = (
                (parsed_test.host or "").lower(),
                parsed_test.port or 5432,
                db_name.lower(),
            )
            primary_target = (
                (parsed_primary.host or "").lower(),
                parsed_primary.port or 5432,
                (parsed_primary.database or "").strip().lower(),
            )
            if test_target == primary_target:
                raise RuntimeError(
                    "Refusing to run live PostgreSQL integration tests: TEST_POSTGRES_URL "
                    "matches DATABASE_URL. Use a separate disposable test branch/database."
                )

    return normalized_test_url


@pytest.fixture(scope="module")
def postgres_engine() -> Engine:
    validated_url = validate_disposable_test_postgres_url(
        TEST_POSTGRES_URL,
        database_url=os.getenv("DATABASE_URL"),
        app_env=os.getenv("APP_ENV"),
        is_disposable_confirmed=_is_truthy_env(os.getenv("TEST_POSTGRES_IS_DISPOSABLE")),
    )
    engine = create_db_engine(validated_url)
    try:
        # Idempotent schema bootstrap (run twice to verify repeatability)
        assert ensure_postgres_validation_functions(engine) is True
        Base.metadata.create_all(bind=engine)
        assert ensure_postgres_cname_trigger(engine) is True

        assert ensure_postgres_validation_functions(engine) is True
        assert ensure_postgres_cname_trigger(engine) is True
        yield engine
    finally:
        engine.dispose()


def test_postgres_validation_functions_live(postgres_engine: Engine) -> None:
    with postgres_engine.connect() as conn:
        # Hosted zone FQDN validation
        assert conn.execute(text("SELECT is_valid_hosted_zone_fqdn('example.com')")).scalar() == 1
        assert conn.execute(text("SELECT is_valid_hosted_zone_fqdn('corp.123')")).scalar() == 1
        assert conn.execute(text("SELECT is_valid_hosted_zone_fqdn('192.168.1.1')")).scalar() == 0
        assert conn.execute(text("SELECT is_valid_hosted_zone_fqdn('EXAMPLE.COM')")).scalar() == 0
        assert conn.execute(text("SELECT is_valid_hosted_zone_fqdn('*.example.com')")).scalar() == 0

        # DNS record FQDN validation
        assert conn.execute(text("SELECT is_valid_dns_record_fqdn('*.example.com')")).scalar() == 1
        assert (
            conn.execute(text("SELECT is_valid_dns_record_fqdn('_sip._tcp.example.com')")).scalar()
            == 1
        )
        assert conn.execute(text("SELECT is_valid_dns_record_fqdn('example.com.')")).scalar() == 0

        # DNS values_json validation (deterministic Python str.strip() whitespace parity)
        locale_info = _get_postgres_locale_info(conn)
        for valid_payload in (
            json.dumps(["1.2.3.4"]),
            json.dumps(["  1.2.3.4  "]),
            json.dumps(["\u00a01.2.3.4\u3000"]),
            json.dumps(["\u200b"]),
        ):
            assert (
                conn.execute(
                    text("SELECT is_valid_dns_values_json(:payload)"),
                    {"payload": valid_payload},
                ).scalar()
                == 1
            ), f"Expected is_valid_dns_values_json to accept {valid_payload!r} ({locale_info})"

        invalid_payloads = [
            "[]",
            "not-json",
            "[123]",
            json.dumps([""]),
            json.dumps([" \t\n\r "]),
            json.dumps(["\u001c\u0085\u00a0\u2003\u3000"]),
            json.dumps(["1.2.3.4", "\t\n"]),
            *(json.dumps([chr(cp)]) for cp in PYTHON_WHITESPACE_CODEPOINTS),
        ]
        for invalid_payload in invalid_payloads:
            assert (
                conn.execute(
                    text("SELECT is_valid_dns_values_json(:payload)"),
                    {"payload": invalid_payload},
                ).scalar()
                == 0
            ), f"Expected is_valid_dns_values_json to reject {invalid_payload!r} ({locale_info})"


def test_postgres_table_check_constraints_reject_malformed_rows_live(
    postgres_engine: Engine,
) -> None:
    suffix = uuid4().hex[:10]
    user_id = f"pg-ck-user-{suffix}"
    zone_id = f"ZPGCK{suffix.upper()}"
    zone_name = f"pgck-{suffix}.example.com"

    with postgres_engine.connect() as conn:
        outer = conn.begin()
        try:
            conn.execute(
                text(
                    "INSERT INTO users "
                    "(id, email, full_name, password_hash, is_active, created_at, updated_at) "
                    "VALUES (:uid, :email, 'PG Check User', 'hash', true, NOW(), NOW())"
                ),
                {"uid": user_id, "email": f"{user_id}@example.com"},
            )

            # Malformed hosted_zones rows rejected by table CHECK constraints
            bad_zones = [
                ("bad-type", zone_name, zone_name, "hybrid"),
                ("bad-case", "UPPER.EXAMPLE.COM", "UPPER.EXAMPLE.COM", "public"),
                ("bad-mismatch", zone_name, f"other-{suffix}.example.com", "public"),
                ("bad-ipv4", "192.168.1.1", "192.168.1.1", "public"),
                ("bad-wild", f"*.{zone_name}", f"*.{zone_name}", "public"),
            ]
            for label, name, norm_name, zone_type in bad_zones:
                with pytest.raises(IntegrityError), conn.begin_nested():
                    conn.execute(
                        text(
                            "INSERT INTO hosted_zones "
                            "(id, owner_id, name, normalized_name, zone_type, comment, "
                            "nameservers_json, created_at, updated_at) "
                            "VALUES (:zid, :uid, :name, :norm_name, :ztype, '', "
                            "'[\"ns-1.awsdns-01.com\"]', NOW(), NOW())"
                        ),
                        {
                            "zid": f"ZBAD{label[:4].upper()}{suffix[:6].upper()}",
                            "uid": user_id,
                            "name": name,
                            "norm_name": norm_name,
                            "ztype": zone_type,
                        },
                    )

            # Valid hosted zone for dns_records constraint checks
            conn.execute(
                text(
                    "INSERT INTO hosted_zones "
                    "(id, owner_id, name, normalized_name, zone_type, comment, "
                    "nameservers_json, created_at, updated_at) "
                    "VALUES (:zid, :uid, :zname, :zname, 'public', '', "
                    "'[\"ns-1.awsdns-01.com\"]', NOW(), NOW())"
                ),
                {"zid": zone_id, "uid": user_id, "zname": zone_name},
            )

            # Reject whitespace-only (ASCII + Unicode) and malformed values_json on INSERT
            locale_info = _get_postgres_locale_info(conn)
            whitespace_only_payloads = [
                json.dumps([" "]),
                json.dumps(["\t"]),
                json.dumps(["\n"]),
                json.dumps(["\u001c"]),
                json.dumps(["\u0085"]),
                json.dumps(["\u00a0"]),
                json.dumps(["\u2003"]),
                json.dumps(["\u3000"]),
                json.dumps([" \t\n\r "]),
                json.dumps(["\u001c\u0085\u00a0\u2003\u3000"]),
                json.dumps(["1.2.3.4", "\u00a0\u3000"]),
            ]
            invalid_values_payloads = [
                *whitespace_only_payloads,
                json.dumps([""]),
                "[]",
                "not-json",
                "[123]",
            ]
            for idx, payload in enumerate(invalid_values_payloads):
                with pytest.raises(IntegrityError), conn.begin_nested():
                    conn.execute(
                        text(
                            "INSERT INTO dns_records "
                            "(id, hosted_zone_id, name, normalized_name, record_type, ttl, "
                            "values_json, routing_policy, comment, created_at, updated_at) "
                            "VALUES (:rid, :zid, :rname, :rname, 'TXT', 300, :vals, "
                            "'simple', '', NOW(), NOW())"
                        ),
                        {
                            "rid": f"pg-bad-val-{idx}-{suffix}",
                            "zid": zone_id,
                            "rname": f"v{idx}.{zone_name}",
                            "vals": payload,
                        },
                    )
                    pytest.fail(
                        f"INSERT unexpectedly accepted invalid values_json={payload!r} "
                        f"({locale_info})"
                    )

            # Reject invalid record_type, negative TTL, and malformed names via table CHECKs
            malformed_records = [
                (f"t1.{zone_name}", f"t1.{zone_name}", "SOA", 300),
                (f"t2.{zone_name}", f"t2.{zone_name}", "A", -1),
                (f"t3.{zone_name}.", f"t3.{zone_name}.", "A", 300),
                (f"UPPER.{zone_name}", f"UPPER.{zone_name}", "A", 300),
                (f"t4.{zone_name}", f"other.{zone_name}", "A", 300),
            ]
            for idx, (rname, rnorm, rtype, ttl) in enumerate(malformed_records):
                with pytest.raises(IntegrityError), conn.begin_nested():
                    conn.execute(
                        text(
                            "INSERT INTO dns_records "
                            "(id, hosted_zone_id, name, normalized_name, record_type, ttl, "
                            "values_json, routing_policy, comment, created_at, updated_at) "
                            "VALUES (:rid, :zid, :rname, :rnorm, :rtype, :ttl, "
                            "'[\"203.0.113.10\"]', 'simple', '', NOW(), NOW())"
                        ),
                        {
                            "rid": f"pg-bad-row-{idx}-{suffix}",
                            "zid": zone_id,
                            "rname": rname,
                            "rnorm": rnorm,
                            "rtype": rtype,
                            "ttl": ttl,
                        },
                    )

            # Verify ordinary non-whitespace strings remain accepted on INSERT and UPDATE
            valid_rec_id = f"pg-valid-rec-{suffix}"
            conn.execute(
                text(
                    "INSERT INTO dns_records "
                    "(id, hosted_zone_id, name, normalized_name, record_type, ttl, "
                    "values_json, routing_policy, comment, created_at, updated_at) "
                    "VALUES (:rid, :zid, :rname, :rname, 'TXT', 300, :vals, "
                    "'simple', '', NOW(), NOW())"
                ),
                {
                    "rid": valid_rec_id,
                    "zid": zone_id,
                    "rname": f"upd.{zone_name}",
                    "vals": json.dumps(['"ok"']),
                },
            )
            for valid_update_vals in (
                json.dumps(['"updated"']),
                json.dumps(["\u00a0203.0.113.10\u3000"]),
            ):
                conn.execute(
                    text("UPDATE dns_records SET values_json = :vals WHERE id = :rid"),
                    {"vals": valid_update_vals, "rid": valid_rec_id},
                )

            # Verify table CHECK constraint rejects ASCII & Unicode whitespace-only on UPDATE
            for ws_payload in whitespace_only_payloads:
                with pytest.raises(IntegrityError), conn.begin_nested():
                    conn.execute(
                        text("UPDATE dns_records SET values_json = :vals WHERE id = :rid"),
                        {"vals": ws_payload, "rid": valid_rec_id},
                    )
                    pytest.fail(
                        f"UPDATE unexpectedly accepted whitespace-only values_json={ws_payload!r} "
                        f"({locale_info})"
                    )
        finally:
            outer.rollback()


def test_postgres_cname_triggers_on_insert_and_update_live(
    postgres_engine: Engine,
) -> None:
    suffix = uuid4().hex[:10]
    user_id = f"pg-cname-user-{suffix}"
    zone_id = f"ZPGCN{suffix.upper()}"
    zone_name = f"pgcname-{suffix}.example.com"

    with postgres_engine.connect() as conn:
        outer = conn.begin()
        try:
            conn.execute(
                text(
                    "INSERT INTO users "
                    "(id, email, full_name, password_hash, is_active, created_at, updated_at) "
                    "VALUES (:uid, :email, 'PG CNAME User', 'hash', true, NOW(), NOW())"
                ),
                {"uid": user_id, "email": f"{user_id}@example.com"},
            )
            conn.execute(
                text(
                    "INSERT INTO hosted_zones "
                    "(id, owner_id, name, normalized_name, zone_type, comment, "
                    "nameservers_json, created_at, updated_at) "
                    "VALUES (:zid, :uid, :zname, :zname, 'public', '', "
                    "'[\"ns-1.awsdns-01.com\"]', NOW(), NOW())"
                ),
                {"zid": zone_id, "uid": user_id, "zname": zone_name},
            )

            # 1. INSERT apex CNAME must fail with CNAME_AT_ZONE_APEX
            with pytest.raises(IntegrityError) as apex_exc, conn.begin_nested():
                conn.execute(
                    text(
                        "INSERT INTO dns_records "
                        "(id, hosted_zone_id, name, normalized_name, record_type, ttl, "
                        "values_json, routing_policy, comment, created_at, updated_at) "
                        "VALUES (:rid, :zid, :zname, :zname, 'CNAME', 300, "
                        "'[\"target.example.com\"]', 'simple', '', NOW(), NOW())"
                    ),
                    {"rid": f"rec-apex-{suffix}", "zid": zone_id, "zname": zone_name},
                )
            assert "CNAME_AT_ZONE_APEX" in str(apex_exc.value)

            # 2. INSERT A at www, then INSERT CNAME at www must fail with CNAME_CONFLICT
            www_name = f"www.{zone_name}"
            alias_name = f"alias.{zone_name}"
            conn.execute(
                text(
                    "INSERT INTO dns_records "
                    "(id, hosted_zone_id, name, normalized_name, record_type, ttl, "
                    "values_json, routing_policy, comment, created_at, updated_at) "
                    "VALUES (:rid, :zid, :rname, :rname, 'A', 300, '[\"203.0.113.10\"]', "
                    "'simple', '', NOW(), NOW())"
                ),
                {"rid": f"rec-www-a-{suffix}", "zid": zone_id, "rname": www_name},
            )
            with pytest.raises(IntegrityError) as conflict_exc, conn.begin_nested():
                conn.execute(
                    text(
                        "INSERT INTO dns_records "
                        "(id, hosted_zone_id, name, normalized_name, record_type, ttl, "
                        "values_json, routing_policy, comment, created_at, updated_at) "
                        "VALUES (:rid, :zid, :rname, :rname, 'CNAME', 300, "
                        "'[\"target.example.com\"]', 'simple', '', NOW(), NOW())"
                    ),
                    {"rid": f"rec-www-cname-{suffix}", "zid": zone_id, "rname": www_name},
                )
            assert "CNAME_CONFLICT" in str(conflict_exc.value)

            # 3. INSERT CNAME at alias, then INSERT A at alias must fail with CNAME_CONFLICT
            alias_rec_id = f"rec-alias-cname-{suffix}"
            conn.execute(
                text(
                    "INSERT INTO dns_records "
                    "(id, hosted_zone_id, name, normalized_name, record_type, ttl, "
                    "values_json, routing_policy, comment, created_at, updated_at) "
                    "VALUES (:rid, :zid, :rname, :rname, 'CNAME', 300, "
                    "'[\"target.example.com\"]', 'simple', '', NOW(), NOW())"
                ),
                {"rid": alias_rec_id, "zid": zone_id, "rname": alias_name},
            )
            with pytest.raises(IntegrityError) as rev_conflict_exc, conn.begin_nested():
                conn.execute(
                    text(
                        "INSERT INTO dns_records "
                        "(id, hosted_zone_id, name, normalized_name, record_type, ttl, "
                        "values_json, routing_policy, comment, created_at, updated_at) "
                        "VALUES (:rid, :zid, :rname, :rname, 'A', 300, '[\"203.0.113.20\"]', "
                        "'simple', '', NOW(), NOW())"
                    ),
                    {"rid": f"rec-alias-a-{suffix}", "zid": zone_id, "rname": alias_name},
                )
            assert "CNAME_CONFLICT" in str(rev_conflict_exc.value)

            # 4. In-place UPDATE of existing CNAME (TTL/value) must succeed (no self-conflict)
            conn.execute(
                text("UPDATE dns_records SET ttl = 600 WHERE id = :rid"),
                {"rid": alias_rec_id},
            )

            # 5. UPDATE existing apex A record to CNAME must fail with CNAME_AT_ZONE_APEX
            apex_a_id = f"rec-apex-a-{suffix}"
            conn.execute(
                text(
                    "INSERT INTO dns_records "
                    "(id, hosted_zone_id, name, normalized_name, record_type, ttl, "
                    "values_json, routing_policy, comment, created_at, updated_at) "
                    "VALUES (:rid, :zid, :zname, :zname, 'A', 300, '[\"203.0.113.1\"]', "
                    "'simple', '', NOW(), NOW())"
                ),
                {"rid": apex_a_id, "zid": zone_id, "zname": zone_name},
            )
            with pytest.raises(IntegrityError) as upd_apex_type_exc, conn.begin_nested():
                conn.execute(
                    text("UPDATE dns_records SET record_type = 'CNAME' WHERE id = :rid"),
                    {"rid": apex_a_id},
                )
            assert "CNAME_AT_ZONE_APEX" in str(upd_apex_type_exc.value)

            # 6. UPDATE existing subdomain CNAME to zone apex name must fail with CNAME_AT_ZONE_APEX
            with pytest.raises(IntegrityError) as upd_apex_name_exc, conn.begin_nested():
                conn.execute(
                    text(
                        "UPDATE dns_records "
                        "SET name = :zname, normalized_name = :zname "
                        "WHERE id = :rid"
                    ),
                    {"zname": zone_name, "rid": alias_rec_id},
                )
            assert "CNAME_AT_ZONE_APEX" in str(upd_apex_name_exc.value)

            # 7. UPDATE existing CNAME to rename onto www (where A exists) -> CNAME_CONFLICT
            with pytest.raises(IntegrityError) as upd_cname_to_www_exc, conn.begin_nested():
                conn.execute(
                    text(
                        "UPDATE dns_records "
                        "SET name = :rname, normalized_name = :rname "
                        "WHERE id = :rid"
                    ),
                    {"rname": www_name, "rid": alias_rec_id},
                )
            assert "CNAME_CONFLICT" in str(upd_cname_to_www_exc.value)

            # 8. UPDATE existing A to rename onto alias (where CNAME exists) -> CNAME_CONFLICT
            with pytest.raises(IntegrityError) as upd_a_to_alias_exc, conn.begin_nested():
                conn.execute(
                    text(
                        "UPDATE dns_records "
                        "SET name = :rname, normalized_name = :rname "
                        "WHERE id = :rid"
                    ),
                    {"rname": alias_name, "rid": f"rec-www-a-{suffix}"},
                )
            assert "CNAME_CONFLICT" in str(upd_a_to_alias_exc.value)

            # 9. UPDATE coexisting TXT at www to CNAME (while A exists at www) -> CNAME_CONFLICT
            www_txt_id = f"rec-www-txt-{suffix}"
            conn.execute(
                text(
                    "INSERT INTO dns_records "
                    "(id, hosted_zone_id, name, normalized_name, record_type, ttl, "
                    "values_json, routing_policy, comment, created_at, updated_at) "
                    "VALUES (:rid, :zid, :rname, :rname, 'TXT', 300, '[\"\\\"hello\\\"\"]', "
                    "'simple', '', NOW(), NOW())"
                ),
                {"rid": www_txt_id, "zid": zone_id, "rname": www_name},
            )
            with pytest.raises(IntegrityError) as upd_txt_to_cname_exc, conn.begin_nested():
                conn.execute(
                    text("UPDATE dns_records SET record_type = 'CNAME' WHERE id = :rid"),
                    {"rid": www_txt_id},
                )
            assert "CNAME_CONFLICT" in str(upd_txt_to_cname_exc.value)
        finally:
            outer.rollback()


def test_postgres_concurrent_cname_insert_conflict_live(
    postgres_engine: Engine,
) -> None:
    """Verify pg_advisory_xact_lock serializes concurrent conflicting A vs CNAME inserts."""
    suffix = uuid4().hex[:10]
    user_id = f"pg-race-user-{suffix}"
    zone_id = f"ZPGRC{suffix.upper()}"
    zone_name = f"pgrace-{suffix}.example.com"
    record_name = f"race.{zone_name}"

    try:
        with postgres_engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO users "
                    "(id, email, full_name, password_hash, is_active, created_at, updated_at) "
                    "VALUES (:uid, :email, 'PG Race User', 'hash', true, NOW(), NOW())"
                ),
                {"uid": user_id, "email": f"{user_id}@example.com"},
            )
            conn.execute(
                text(
                    "INSERT INTO hosted_zones "
                    "(id, owner_id, name, normalized_name, zone_type, comment, "
                    "nameservers_json, created_at, updated_at) "
                    "VALUES (:zid, :uid, :zname, :zname, 'public', '', "
                    "'[\"ns-1.awsdns-01.com\"]', NOW(), NOW())"
                ),
                {"zid": zone_id, "uid": user_id, "zname": zone_name},
            )

        barrier = threading.Barrier(2, timeout=15)

        def insert_record(record_type: str, values_json: str) -> str:
            with postgres_engine.begin() as conn:
                barrier.wait()
                conn.execute(
                    text(
                        "INSERT INTO dns_records "
                        "(id, hosted_zone_id, name, normalized_name, record_type, ttl, "
                        "values_json, routing_policy, comment, created_at, updated_at) "
                        "VALUES (:rid, :zid, :rname, :rname, :rtype, 300, :vals, "
                        "'simple', '', NOW(), NOW())"
                    ),
                    {
                        "rid": f"rec-race-{record_type.lower()}-{suffix}",
                        "zid": zone_id,
                        "rname": record_name,
                        "rtype": record_type,
                        "vals": values_json,
                    },
                )
            return record_type

        successes: list[str] = []
        conflicts: list[IntegrityError] = []

        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [
                pool.submit(insert_record, "A", '["203.0.113.55"]'),
                pool.submit(insert_record, "CNAME", '["target.example.com"]'),
            ]
            for fut in futures:
                try:
                    successes.append(fut.result())
                except IntegrityError as exc:
                    conflicts.append(exc)

        assert len(successes) == 1
        assert len(conflicts) == 1
        assert "CNAME_CONFLICT" in str(conflicts[0])

        with postgres_engine.connect() as conn:
            count = conn.execute(
                text(
                    "SELECT COUNT(*) FROM dns_records "
                    "WHERE hosted_zone_id = :zid AND normalized_name = :rname"
                ),
                {"zid": zone_id, "rname": record_name},
            ).scalar_one()
            assert count == 1
    finally:
        # Clean up only the dedicated test user row (cascades to hosted_zones & dns_records)
        with postgres_engine.begin() as conn:
            conn.execute(text("DELETE FROM users WHERE id = :uid"), {"uid": user_id})
