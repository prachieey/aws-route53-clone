from __future__ import annotations

import json
import sys
from contextlib import contextmanager
from typing import Any
from unittest.mock import MagicMock

import pytest
from sqlalchemy.exc import IntegrityError

from app.core.domain import is_valid_dns_values_json
from app.db.database import create_db_engine, normalize_database_url
from app.db.postgres_schema import (
    POSTGRES_CNAME_TRIGGER_CREATE_SQL,
    POSTGRES_CNAME_TRIGGER_DROP_SQL,
    POSTGRES_CNAME_TRIGGER_FUNCTION_SQL,
    POSTGRES_IS_VALID_DNS_RECORD_FQDN_SQL,
    POSTGRES_IS_VALID_DNS_VALUES_JSON_SQL,
    POSTGRES_IS_VALID_HOSTED_ZONE_FQDN_SQL,
    POSTGRES_WHITESPACE_U_LITERAL,
    PYTHON_WHITESPACE_CODEPOINTS,
    ensure_postgres_cname_trigger,
    ensure_postgres_validation_functions,
)
from app.services.dns_record_service import DnsRecordService
from tests.integration.test_postgres_live import validate_disposable_test_postgres_url


def test_normalize_database_url_converts_postgres_schemes_to_psycopg() -> None:
    assert (
        normalize_database_url("postgres://user:pass@ep-demo.neon.tech/neondb?sslmode=require")
        == "postgresql+psycopg://user:pass@ep-demo.neon.tech/neondb?sslmode=require"
    )
    assert (
        normalize_database_url("postgresql://user:pass@ep-demo.neon.tech/neondb?sslmode=require")
        == "postgresql+psycopg://user:pass@ep-demo.neon.tech/neondb?sslmode=require"
    )
    assert (
        normalize_database_url("postgresql+psycopg://user:pass@host/db")
        == "postgresql+psycopg://user:pass@host/db"
    )
    assert normalize_database_url("sqlite:///./data/route53.db") == "sqlite:///./data/route53.db"


def test_create_db_engine_configures_postgresql_pooling_safely() -> None:
    engine = create_db_engine("postgresql://user:pass@localhost:5432/route53?sslmode=require")
    try:
        assert engine.dialect.name == "postgresql"
        assert engine.driver == "psycopg"
        assert engine.pool._pre_ping is True
        assert engine.pool._recycle == 300
    finally:
        engine.dispose()


def test_postgres_schema_helpers_are_noops_on_sqlite() -> None:
    engine = create_db_engine("sqlite:///:memory:")
    try:
        assert ensure_postgres_validation_functions(engine) is False
        assert ensure_postgres_cname_trigger(engine) is False
    finally:
        engine.dispose()


def test_postgres_schema_helpers_execute_idempotent_ddl_on_postgresql() -> None:
    executed_sql: list[str] = []

    mock_conn = MagicMock()
    mock_conn.execute.side_effect = lambda stmt: executed_sql.append(str(stmt))

    @contextmanager
    def fake_begin() -> Any:
        yield mock_conn

    mock_engine = MagicMock()
    mock_engine.dialect.name = "postgresql"
    mock_engine.begin.side_effect = fake_begin

    assert ensure_postgres_validation_functions(mock_engine) is True
    assert executed_sql == [
        POSTGRES_IS_VALID_HOSTED_ZONE_FQDN_SQL,
        POSTGRES_IS_VALID_DNS_RECORD_FQDN_SQL,
        POSTGRES_IS_VALID_DNS_VALUES_JSON_SQL,
    ]

    executed_sql.clear()
    assert ensure_postgres_cname_trigger(mock_engine) is True
    assert executed_sql == [
        POSTGRES_CNAME_TRIGGER_FUNCTION_SQL,
        POSTGRES_CNAME_TRIGGER_DROP_SQL,
        POSTGRES_CNAME_TRIGGER_CREATE_SQL,
    ]


def test_postgres_cname_trigger_ddl_uses_advisory_lock_and_check_violation_errcode() -> None:
    assert "pg_advisory_xact_lock" in POSTGRES_CNAME_TRIGGER_FUNCTION_SQL
    assert "CNAME_AT_ZONE_APEX" in POSTGRES_CNAME_TRIGGER_FUNCTION_SQL
    assert "CNAME_CONFLICT" in POSTGRES_CNAME_TRIGGER_FUNCTION_SQL
    assert "ERRCODE = '23514'" in POSTGRES_CNAME_TRIGGER_FUNCTION_SQL


def test_translate_integrity_error_handles_postgresql_cname_trigger_errors() -> None:
    apex_exc = IntegrityError(
        "INSERT INTO dns_records ...",
        {},
        Exception("CNAME_AT_ZONE_APEX\nCONTEXT: PL/pgSQL function fn_dns_records_enforce_cname()"),
    )
    apex_err = DnsRecordService._translate_integrity_error(
        apex_exc,
        normalized_name="example.com",
        record_type="CNAME",
    )
    assert apex_err.status_code == 422
    assert apex_err.code == "CNAME_APEX_NOT_ALLOWED"

    conflict_exc = IntegrityError(
        "INSERT INTO dns_records ...",
        {},
        Exception("CNAME_CONFLICT\nCONTEXT: PL/pgSQL function fn_dns_records_enforce_cname()"),
    )
    conflict_err = DnsRecordService._translate_integrity_error(
        conflict_exc,
        normalized_name="www.example.com",
        record_type="CNAME",
    )
    assert conflict_err.status_code == 409
    assert conflict_err.code == "DNS_RECORD_CNAME_CONFLICT"


def test_dns_values_json_whitespace_rejection_parity() -> None:
    expected_codepoints = tuple(cp for cp in range(sys.maxunicode + 1) if chr(cp).strip() == "")
    assert expected_codepoints == PYTHON_WHITESPACE_CODEPOINTS
    assert len(PYTHON_WHITESPACE_CODEPOINTS) == 29

    # Ensure PostgreSQL uses the explicit, locale-independent whitespace character set
    assert "[[:space:]]" not in POSTGRES_IS_VALID_DNS_VALUES_JSON_SQL
    assert "btrim(elem #>> '{}')" not in POSTGRES_IS_VALID_DNS_VALUES_JSON_SQL
    assert (
        f"btrim(elem #>> '{{}}', {POSTGRES_WHITESPACE_U_LITERAL}) = ''"
        in POSTGRES_IS_VALID_DNS_VALUES_JSON_SQL
    )
    for cp in expected_codepoints:
        assert f"\\{cp:04X}" in POSTGRES_WHITESPACE_U_LITERAL

    # Ordinary non-whitespace strings remain accepted (even padded with Unicode spaces)
    for valid_val in ("1.2.3.4", "  1.2.3.4  ", "\u00a01.2.3.4\u3000", "\u200b"):
        assert is_valid_dns_values_json(json.dumps([valid_val])) == 1

    # Every Python str.strip() whitespace character and mixed combinations are rejected
    assert is_valid_dns_values_json(json.dumps([""])) == 0
    for cp in expected_codepoints:
        ws = chr(cp)
        assert is_valid_dns_values_json(json.dumps([ws])) == 0
        assert is_valid_dns_values_json(json.dumps(["1.2.3.4", ws])) == 0

    for mixed in (" \t\n\r ", "\u001c\u0085\u00a0\u2003\u3000"):
        assert is_valid_dns_values_json(json.dumps([mixed])) == 0
        assert is_valid_dns_values_json(json.dumps(["1.2.3.4", mixed])) == 0


def test_disposable_test_postgres_url_guardrails() -> None:
    valid_test_url = "postgresql://user:pass@ep-test-branch.neon.tech/route53_test?sslmode=require"

    # Rejects APP_ENV=production
    with pytest.raises(RuntimeError, match="APP_ENV=production"):
        validate_disposable_test_postgres_url(
            valid_test_url,
            app_env="production",
            is_disposable_confirmed=True,
        )

    # Rejects missing disposable confirmation
    with pytest.raises(RuntimeError, match="TEST_POSTGRES_IS_DISPOSABLE=1"):
        validate_disposable_test_postgres_url(
            valid_test_url,
            app_env="test",
            is_disposable_confirmed=False,
        )

    # Rejects non-PostgreSQL URLs
    with pytest.raises(RuntimeError, match="PostgreSQL connection URL"):
        validate_disposable_test_postgres_url(
            "sqlite:///./data/route53_test.db",
            app_env="test",
            is_disposable_confirmed=True,
        )

    # Rejects production/default database names without 'test'
    for non_test_db in ("neondb", "postgres", "route53"):
        with pytest.raises(RuntimeError, match="contains 'test'"):
            validate_disposable_test_postgres_url(
                f"postgresql://user:pass@ep-prod.neon.tech/{non_test_db}?sslmode=require",
                app_env="test",
                is_disposable_confirmed=True,
            )

    # Rejects URL matching DATABASE_URL
    with pytest.raises(RuntimeError, match="matches DATABASE_URL"):
        validate_disposable_test_postgres_url(
            valid_test_url,
            database_url=valid_test_url,
            app_env="test",
            is_disposable_confirmed=True,
        )

    # Accepts dedicated disposable test database URL distinct from DATABASE_URL
    normalized = validate_disposable_test_postgres_url(
        valid_test_url,
        database_url="postgresql://user:pass@ep-prod.neon.tech/neondb?sslmode=require",
        app_env="test",
        is_disposable_confirmed=True,
    )
    assert normalized == (
        "postgresql+psycopg://user:pass@ep-test-branch.neon.tech/route53_test?sslmode=require"
    )
