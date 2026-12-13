from __future__ import annotations

from sqlalchemy import Engine, text

POSTGRES_IS_VALID_HOSTED_ZONE_FQDN_SQL = """
CREATE OR REPLACE FUNCTION is_valid_hosted_zone_fqdn(val TEXT)
RETURNS INTEGER
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    labels TEXT[];
    label TEXT;
    idx INTEGER;
    is_ipv4 BOOLEAN := FALSE;
BEGIN
    IF val IS NULL OR length(val) = 0 OR length(val) > 253 THEN
        RETURN 0;
    END IF;

    IF val <> lower(btrim(val)) OR left(val, 1) = '.' OR right(val, 1) = '.' THEN
        RETURN 0;
    END IF;

    labels := string_to_array(val, '.');
    IF array_length(labels, 1) IS NULL OR array_length(labels, 1) < 2 THEN
        RETURN 0;
    END IF;

    IF array_length(labels, 1) = 4 THEN
        is_ipv4 := TRUE;
        FOR idx IN 1..4 LOOP
            label := labels[idx];
            IF label !~ '^(0|[1-9][0-9]{0,2})$' OR label::INTEGER > 255 THEN
                is_ipv4 := FALSE;
                EXIT;
            END IF;
        END LOOP;
        IF is_ipv4 THEN
            RETURN 0;
        END IF;
    END IF;

    FOR idx IN 1..array_length(labels, 1) LOOP
        label := labels[idx];
        IF length(label) = 0 OR length(label) > 63 THEN
            RETURN 0;
        END IF;
        IF label !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' THEN
            RETURN 0;
        END IF;
    END LOOP;

    RETURN 1;
END;
$$;
"""

POSTGRES_IS_VALID_DNS_RECORD_FQDN_SQL = """
CREATE OR REPLACE FUNCTION is_valid_dns_record_fqdn(val TEXT)
RETURNS INTEGER
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    labels TEXT[];
    label TEXT;
    idx INTEGER;
BEGIN
    IF val IS NULL OR length(val) = 0 OR length(val) > 253 THEN
        RETURN 0;
    END IF;

    IF val <> lower(btrim(val)) OR left(val, 1) = '.' OR right(val, 1) = '.' THEN
        RETURN 0;
    END IF;

    labels := string_to_array(val, '.');
    IF array_length(labels, 1) IS NULL OR array_length(labels, 1) < 2 THEN
        RETURN 0;
    END IF;

    FOR idx IN 1..array_length(labels, 1) LOOP
        label := labels[idx];
        IF length(label) = 0 OR length(label) > 63 THEN
            RETURN 0;
        END IF;
        IF idx = 1 AND label = '*' THEN
            CONTINUE;
        END IF;
        IF label !~ '^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?$' THEN
            RETURN 0;
        END IF;
    END LOOP;

    RETURN 1;
END;
$$;
"""

PYTHON_WHITESPACE_CODEPOINTS: tuple[int, ...] = (
    *range(0x0009, 0x000E),  # U+0009..U+000D
    *range(0x001C, 0x0021),  # U+001C..U+0020
    0x0085,
    0x00A0,
    0x1680,
    *range(0x2000, 0x200B),  # U+2000..U+200A
    0x2028,
    0x2029,
    0x202F,
    0x205F,
    0x3000,
)

POSTGRES_WHITESPACE_U_LITERAL = (
    "U&'" + "".join(f"\\{cp:04X}" for cp in PYTHON_WHITESPACE_CODEPOINTS) + "'"
)

POSTGRES_IS_VALID_DNS_VALUES_JSON_SQL = f"""
CREATE OR REPLACE FUNCTION is_valid_dns_values_json(val TEXT)
RETURNS INTEGER
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    parsed JSONB;
    item_count INTEGER;
    elem JSONB;
BEGIN
    IF val IS NULL THEN
        RETURN 0;
    END IF;

    BEGIN
        parsed := val::JSONB;
    EXCEPTION WHEN invalid_text_representation THEN
        RETURN 0;
    END;

    IF jsonb_typeof(parsed) <> 'array' THEN
        RETURN 0;
    END IF;

    item_count := jsonb_array_length(parsed);
    IF item_count < 1 OR item_count > 100 THEN
        RETURN 0;
    END IF;

    FOR elem IN SELECT value FROM jsonb_array_elements(parsed) LOOP
        IF jsonb_typeof(elem) <> 'string' THEN
            RETURN 0;
        END IF;
        IF btrim(elem #>> '{{}}', {POSTGRES_WHITESPACE_U_LITERAL}) = '' THEN
            RETURN 0;
        END IF;
    END LOOP;

    RETURN 1;
END;
$$;
"""

POSTGRES_CNAME_TRIGGER_FUNCTION_SQL = """
CREATE OR REPLACE FUNCTION fn_dns_records_enforce_cname()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(
        hashtext(NEW.hosted_zone_id || ':' || NEW.normalized_name)
    );

    IF NEW.record_type = 'CNAME' THEN
        IF EXISTS (
            SELECT 1
            FROM hosted_zones
            WHERE hosted_zones.id = NEW.hosted_zone_id
              AND hosted_zones.normalized_name = NEW.normalized_name
        ) THEN
            RAISE EXCEPTION 'CNAME_AT_ZONE_APEX' USING ERRCODE = '23514';
        END IF;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM dns_records
        WHERE dns_records.hosted_zone_id = NEW.hosted_zone_id
          AND dns_records.normalized_name = NEW.normalized_name
          AND (TG_OP = 'INSERT' OR dns_records.id <> NEW.id)
          AND (NEW.record_type = 'CNAME' OR dns_records.record_type = 'CNAME')
    ) THEN
        RAISE EXCEPTION 'CNAME_CONFLICT' USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;
"""

POSTGRES_CNAME_TRIGGER_DROP_SQL = """
DROP TRIGGER IF EXISTS trg_dns_records_cname_enforce ON dns_records;
"""

POSTGRES_CNAME_TRIGGER_CREATE_SQL = """
CREATE TRIGGER trg_dns_records_cname_enforce
BEFORE INSERT OR UPDATE ON dns_records
FOR EACH ROW
EXECUTE FUNCTION fn_dns_records_enforce_cname();
"""


def ensure_postgres_validation_functions(engine: Engine) -> bool:
    """Idempotently create PostgreSQL validation functions required by table CHECK constraints."""
    if engine.dialect.name != "postgresql":
        return False

    with engine.begin() as conn:
        conn.execute(text(POSTGRES_IS_VALID_HOSTED_ZONE_FQDN_SQL))
        conn.execute(text(POSTGRES_IS_VALID_DNS_RECORD_FQDN_SQL))
        conn.execute(text(POSTGRES_IS_VALID_DNS_VALUES_JSON_SQL))
    return True


def ensure_postgres_cname_trigger(engine: Engine) -> bool:
    """Idempotently install PostgreSQL CNAME apex and exclusivity enforcement triggers."""
    if engine.dialect.name != "postgresql":
        return False

    with engine.begin() as conn:
        conn.execute(text(POSTGRES_CNAME_TRIGGER_FUNCTION_SQL))
        conn.execute(text(POSTGRES_CNAME_TRIGGER_DROP_SQL))
        conn.execute(text(POSTGRES_CNAME_TRIGGER_CREATE_SQL))
    return True
