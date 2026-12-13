from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Literal

from app.core.dns_validation import (
    DEFAULT_TTL,
    SUPPORTED_DNS_RECORD_TYPES,
    DnsRecordType,
    resolve_record_name_for_zone,
    validate_record_values,
    validate_ttl,
)
from app.core.domain import normalize_hosted_zone_name

MAX_BIND_FILE_BYTES = 512 * 1024  # 512 KB
MAX_BIND_RECORDS = 1000

_SUPPORTED_TYPE_SET: frozenset[str] = frozenset(SUPPORTED_DNS_RECORD_TYPES)
_KNOWN_UNSUPPORTED_TYPES: frozenset[str] = frozenset(
    {
        "SOA",
        "HINFO",
        "MINFO",
        "RP",
        "AFSDB",
        "LOC",
        "NAPTR",
        "KX",
        "CERT",
        "DNAME",
        "DS",
        "SSHFP",
        "IPSECKEY",
        "RRSIG",
        "NSEC",
        "DNSKEY",
        "DHCID",
        "NSEC3",
        "NSEC3PARAM",
        "TLSA",
        "SMIMEA",
        "CDS",
        "CDNSKEY",
        "OPENPGPKEY",
        "CSYNC",
        "SVCB",
        "HTTPS",
        "SPF",
        "URI",
        "ALIAS",
    }
)
_DNS_CLASSES: frozenset[str] = frozenset({"IN", "CH", "HS", "CS"})
_TTL_UNIT_RE = re.compile(r"^(?:(\d+)w)?(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$", re.I)

ParsedRecordStatus = Literal["valid", "invalid"]


@dataclass
class BindParsedRecord:
    """A grouped candidate DNS Resource Record Set parsed from a BIND zone file."""

    name: str
    record_type: DnsRecordType
    ttl: int
    values: list[str]
    line_numbers: list[int] = field(default_factory=list)
    status: ParsedRecordStatus = "valid"
    error: str | None = None


@dataclass
class BindParseError:
    """A line-level syntax or validation error encountered while parsing a BIND file."""

    line: int
    raw_line: str
    message: str


@dataclass
class BindParseResult:
    """Complete result of parsing a BIND zone file."""

    records: list[BindParsedRecord] = field(default_factory=list)
    errors: list[BindParseError] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


def parse_bind_ttl(token: str) -> int | None:
    """Parse a BIND TTL duration token (e.g., '300', '1h', '30m', '1d12h') into seconds."""
    stripped = token.strip()
    if not stripped:
        return None
    if stripped.isdigit():
        return int(stripped)
    match = _TTL_UNIT_RE.match(stripped)
    if not match or not any(match.groups()):
        return None
    weeks, days, hours, minutes, seconds = (int(g or 0) for g in match.groups())
    return weeks * 604800 + days * 86400 + hours * 3600 + minutes * 60 + seconds


def _strip_comment_outside_quotes(line: str) -> str:
    """Strip BIND ';' comments while preserving semicolons inside quoted strings."""
    in_quotes = False
    escaped = False
    out: list[str] = []
    for ch in line:
        if escaped:
            out.append(ch)
            escaped = False
            continue
        if ch == "\\" and in_quotes:
            out.append(ch)
            escaped = True
            continue
        if ch == '"':
            in_quotes = not in_quotes
            out.append(ch)
            continue
        if ch == ";" and not in_quotes:
            break
        out.append(ch)
    return "".join(out)


def _join_logical_lines(content: str) -> tuple[list[tuple[int, str, bool]], list[BindParseError]]:
    """Collapse BIND multi-line parenthesized records into logical lines.

    Returns a list of ``(start_line_number, logical_text, had_leading_whitespace)``
    plus any unclosed parenthesis errors.
    """
    logical_lines: list[tuple[int, str, bool]] = []
    errors: list[BindParseError] = []

    raw_lines = content.splitlines()
    buf_parts: list[str] = []
    start_line = 0
    had_leading_ws = False
    paren_depth = 0

    for idx, raw_line in enumerate(raw_lines, start=1):
        stripped_comment = _strip_comment_outside_quotes(raw_line)
        if paren_depth == 0:
            if not stripped_comment.strip():
                continue
            start_line = idx
            had_leading_ws = raw_line[0].isspace() if raw_line else False
            buf_parts = []

        cleaned_chars: list[str] = []
        in_quotes = False
        escaped = False
        for ch in stripped_comment:
            if escaped:
                cleaned_chars.append(ch)
                escaped = False
                continue
            if ch == "\\" and in_quotes:
                cleaned_chars.append(ch)
                escaped = True
                continue
            if ch == '"':
                in_quotes = not in_quotes
                cleaned_chars.append(ch)
                continue
            if not in_quotes and ch == "(":
                paren_depth += 1
                cleaned_chars.append(" ")
                continue
            if not in_quotes and ch == ")":
                if paren_depth == 0:
                    errors.append(
                        BindParseError(
                            line=idx,
                            raw_line=raw_line.strip()[:200],
                            message="Unexpected closing parenthesis ')'.",
                        )
                    )
                else:
                    paren_depth -= 1
                cleaned_chars.append(" ")
                continue
            cleaned_chars.append(ch)

        buf_parts.append("".join(cleaned_chars))

        if paren_depth == 0:
            joined = " ".join(part.strip() for part in buf_parts if part.strip())
            if joined:
                logical_lines.append((start_line, joined, had_leading_ws))
            buf_parts = []

    if paren_depth > 0:
        errors.append(
            BindParseError(
                line=start_line,
                raw_line=" ".join(buf_parts).strip()[:200],
                message="Unclosed parenthesis '(' in multi-line BIND record.",
            )
        )

    return logical_lines, errors


def _tokenize_prefix_and_rdata(line: str, had_leading_ws: bool) -> list[str]:
    """Split a logical BIND line into whitespace-separated tokens, keeping quoted strings intact."""
    tokens: list[str] = []
    current: list[str] = []
    in_quotes = False
    escaped = False

    if had_leading_ws:
        tokens.append("")

    for ch in line:
        if escaped:
            current.append(ch)
            escaped = False
            continue
        if ch == "\\" and in_quotes:
            current.append(ch)
            escaped = True
            continue
        if ch == '"':
            in_quotes = not in_quotes
            current.append(ch)
            continue
        if ch.isspace() and not in_quotes:
            if current:
                tokens.append("".join(current))
                current = []
            continue
        current.append(ch)

    if current:
        tokens.append("".join(current))
    return tokens


def _resolve_owner_name(raw_owner: str, origin: str) -> str:
    """Resolve a BIND owner token relative to the current $ORIGIN."""
    token = raw_owner.strip()
    if token == "@":
        return origin
    if token.endswith("."):
        return token[:-1]
    return f"{token}.{origin}"


def _resolve_target_token(raw_target: str, origin: str, *, allow_dot: bool = False) -> str:
    """Resolve a BIND RDATA target domain token relative to $ORIGIN (RFC 1035).

    Tokens ending in ``.`` are absolute FQDNs; ``@`` resolves to the current
    ``$ORIGIN``; ``.`` is preserved for SRV service-unavailable targets when
    ``allow_dot=True``; all other non-empty tokens (including dotted relative
    names like ``mail.sub``) are appended to ``origin``.
    """
    token = raw_target.strip()
    if not token:
        return ""
    if allow_dot and token == ".":
        return "."
    if token == "@":
        return origin
    if token.endswith("."):
        return token[:-1]
    return f"{token}.{origin}"


def _normalize_bind_rdata(record_type: DnsRecordType, rdata_tokens: list[str], origin: str) -> str:
    """Convert BIND RDATA tokens into the canonical input string expected by dns_validation."""
    if record_type in ("A", "AAAA"):
        return " ".join(rdata_tokens)
    if record_type in ("CNAME", "NS", "PTR"):
        if len(rdata_tokens) != 1:
            return " ".join(rdata_tokens)
        return _resolve_target_token(rdata_tokens[0], origin)
    if record_type == "MX":
        if len(rdata_tokens) == 2:
            return f"{rdata_tokens[0]} {_resolve_target_token(rdata_tokens[1], origin)}"
        return " ".join(rdata_tokens)
    if record_type == "SRV":
        if len(rdata_tokens) == 4:
            target = _resolve_target_token(rdata_tokens[3], origin, allow_dot=True)
            return f"{rdata_tokens[0]} {rdata_tokens[1]} {rdata_tokens[2]} {target}"
        return " ".join(rdata_tokens)
    if record_type in ("TXT", "CAA"):
        return " ".join(rdata_tokens)
    return " ".join(rdata_tokens)


def parse_bind_zone_file(
    content: str,
    zone_name: str,
    *,
    default_ttl: int = DEFAULT_TTL,
) -> BindParseResult:
    """Parse a BIND zone file into validated Route 53 Resource Record Sets."""
    canonical_zone = normalize_hosted_zone_name(zone_name)
    result = BindParseResult()

    if len(content.encode("utf-8")) > MAX_BIND_FILE_BYTES:
        result.errors.append(
            BindParseError(
                line=1,
                raw_line="",
                message=f"BIND zone file exceeds maximum size of {MAX_BIND_FILE_BYTES // 1024} KB.",
            )
        )
        return result

    logical_lines, line_errors = _join_logical_lines(content)
    result.errors.extend(line_errors)

    current_origin = canonical_zone
    current_ttl = default_ttl
    last_owner: str | None = None

    # Group parsed valid RRs by (normalized_name, record_type) while preserving order
    grouped_order: list[tuple[str, DnsRecordType]] = []
    grouped_map: dict[tuple[str, DnsRecordType], BindParsedRecord] = {}
    rr_count = 0

    for line_num, text, had_leading_ws in logical_lines:
        first_token = text.split(None, 1)[0].upper() if text.strip() else ""

        # Directives
        if first_token == "$ORIGIN":
            parts = text.split()
            if len(parts) != 2:
                result.errors.append(
                    BindParseError(
                        line=line_num,
                        raw_line=text[:200],
                        message="$ORIGIN directive requires exactly one domain name.",
                    )
                )
                continue
            raw_origin = parts[1].strip()
            if raw_origin == "@":
                candidate_origin = current_origin
            elif raw_origin.endswith("."):
                candidate_origin = raw_origin[:-1]
            else:
                candidate_origin = f"{raw_origin}.{current_origin}"
            try:
                current_origin = normalize_hosted_zone_name(candidate_origin)
            except ValueError as exc:
                result.errors.append(
                    BindParseError(
                        line=line_num,
                        raw_line=text[:200],
                        message=f"Invalid $ORIGIN directive: {exc}",
                    )
                )
            continue

        if first_token == "$TTL":
            parts = text.split()
            if len(parts) < 2:
                result.errors.append(
                    BindParseError(
                        line=line_num,
                        raw_line=text[:200],
                        message="$TTL directive requires a duration value.",
                    )
                )
                continue
            parsed_ttl = parse_bind_ttl(parts[1])
            if parsed_ttl is None:
                result.errors.append(
                    BindParseError(
                        line=line_num,
                        raw_line=text[:200],
                        message=f"Invalid $TTL value: {parts[1]!r}.",
                    )
                )
                continue
            try:
                current_ttl = validate_ttl(parsed_ttl)
            except ValueError as exc:
                result.errors.append(
                    BindParseError(
                        line=line_num,
                        raw_line=text[:200],
                        message=str(exc),
                    )
                )
            continue

        if text.startswith("$"):
            directive = text.split()[0]
            result.warnings.append(f"Line {line_num}: Ignored unsupported directive {directive}.")
            continue

        tokens = _tokenize_prefix_and_rdata(text, had_leading_ws)
        if not tokens:
            continue

        owner_token = tokens[0]
        idx = 1
        if owner_token == "":
            if last_owner is None:
                result.errors.append(
                    BindParseError(
                        line=line_num,
                        raw_line=text[:200],
                        message=(
                            "Record starts with whitespace but has no previous owner name "
                            "to inherit."
                        ),
                    )
                )
                continue
            resolved_owner = last_owner
        else:
            resolved_owner = _resolve_owner_name(owner_token, current_origin)
            last_owner = resolved_owner

        # Parse optional [TTL] and [CLASS] in either order
        record_ttl = current_ttl
        seen_ttl = False
        seen_class = False

        while idx < len(tokens):
            tok = tokens[idx]
            upper_tok = tok.upper()
            if not seen_class and upper_tok in _DNS_CLASSES:
                if upper_tok != "IN":
                    result.warnings.append(
                        f"Line {line_num}: Skipped non-IN DNS class '{upper_tok}'."
                    )
                    idx = len(tokens)
                    break
                seen_class = True
                idx += 1
                continue
            if (
                not seen_ttl
                and upper_tok not in _SUPPORTED_TYPE_SET
                and upper_tok not in _KNOWN_UNSUPPORTED_TYPES
            ):
                maybe_ttl = parse_bind_ttl(tok)
                if maybe_ttl is not None:
                    record_ttl = maybe_ttl
                    seen_ttl = True
                    idx += 1
                    continue
            break

        if idx >= len(tokens):
            continue

        raw_type = tokens[idx].upper()
        idx += 1
        rdata_tokens = tokens[idx:]

        if raw_type in _KNOWN_UNSUPPORTED_TYPES:
            result.warnings.append(
                f"Line {line_num}: Skipped unsupported record type {raw_type} "
                f"for '{resolved_owner}'."
            )
            continue

        if raw_type not in _SUPPORTED_TYPE_SET:
            result.errors.append(
                BindParseError(
                    line=line_num,
                    raw_line=text[:200],
                    message=f"Unknown or unsupported DNS record type '{raw_type}'.",
                )
            )
            continue

        if not rdata_tokens:
            result.errors.append(
                BindParseError(
                    line=line_num,
                    raw_line=text[:200],
                    message=f"Missing value for {raw_type} record '{resolved_owner}'.",
                )
            )
            continue

        rr_count += 1
        if rr_count > MAX_BIND_RECORDS:
            result.errors.append(
                BindParseError(
                    line=line_num,
                    raw_line=text[:200],
                    message=(
                        f"BIND zone file exceeds maximum of {MAX_BIND_RECORDS} resource records."
                    ),
                )
            )
            break

        record_type: DnsRecordType = raw_type  # type: ignore[assignment]
        rdata_str = _normalize_bind_rdata(record_type, rdata_tokens, current_origin)

        try:
            normalized_name = resolve_record_name_for_zone(resolved_owner, canonical_zone)
            validated_ttl = validate_ttl(record_ttl)
            canonical_single = validate_record_values(record_type, [rdata_str])[0]
        except ValueError as exc:
            result.errors.append(
                BindParseError(
                    line=line_num,
                    raw_line=text[:200],
                    message=str(exc),
                )
            )
            continue

        if record_type == "CNAME" and normalized_name == canonical_zone:
            result.errors.append(
                BindParseError(
                    line=line_num,
                    raw_line=text[:200],
                    message="CNAME records are not allowed at the hosted zone apex.",
                )
            )
            continue

        key = (normalized_name, record_type)
        if key not in grouped_map:
            entry = BindParsedRecord(
                name=normalized_name,
                record_type=record_type,
                ttl=validated_ttl,
                values=[canonical_single],
                line_numbers=[line_num],
            )
            grouped_map[key] = entry
            grouped_order.append(key)
        else:
            existing = grouped_map[key]
            existing.line_numbers.append(line_num)
            if canonical_single not in existing.values:
                existing.values.append(canonical_single)

    # Post-grouping validation: CNAME single-value & intra-file CNAME coexistence
    names_with_types: dict[str, set[DnsRecordType]] = {}
    for name, rtype in grouped_order:
        names_with_types.setdefault(name, set()).add(rtype)

    for key in grouped_order:
        entry = grouped_map[key]
        try:
            entry.values = validate_record_values(entry.record_type, entry.values)
        except ValueError as exc:
            entry.status = "invalid"
            entry.error = str(exc)
            result.errors.append(
                BindParseError(
                    line=entry.line_numbers[0],
                    raw_line=f"{entry.name} {entry.record_type}",
                    message=str(exc),
                )
            )
            result.records.append(entry)
            continue

        types_at_name = names_with_types.get(entry.name, set())
        if "CNAME" in types_at_name and len(types_at_name) > 1:
            entry.status = "invalid"
            entry.error = f"CNAME records cannot coexist with other record types at '{entry.name}'."
            result.errors.append(
                BindParseError(
                    line=entry.line_numbers[0],
                    raw_line=f"{entry.name} {entry.record_type}",
                    message=entry.error,
                )
            )

        result.records.append(entry)

    return result


def _format_bind_rdata_value(record_type: DnsRecordType, value: str) -> str:
    """Format a canonical stored DNS record value as valid BIND RDATA."""
    if record_type in ("CNAME", "NS", "PTR"):
        return value if value.endswith(".") else f"{value}."
    if record_type == "MX":
        parts = value.split(None, 1)
        if len(parts) == 2:
            target = parts[1] if parts[1].endswith(".") else f"{parts[1]}."
            return f"{parts[0]} {target}"
    if record_type == "SRV":
        parts = value.split()
        if len(parts) == 4:
            target = parts[3]
            if target != "." and not target.endswith("."):
                target = f"{target}."
            return f"{parts[0]} {parts[1]} {parts[2]} {target}"
    return value


def render_bind_zone_file(
    *,
    zone_id: str,
    zone_name: str,
    zone_type: str,
    records: list[tuple[str, DnsRecordType, int, list[str], str]],
) -> str:
    """Render a Hosted Zone and its DNS records in standard BIND zone-file format.

    Each tuple in ``records`` is ``(name, record_type, ttl, values, comment)``.
    """
    canonical_zone = normalize_hosted_zone_name(zone_name)
    exported_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    lines: list[str] = [
        "; AWS Route 53 Clone — BIND Zone File Export",
        f"; Hosted Zone: {canonical_zone} ({zone_id})",
        f"; Zone Type: {zone_type}",
        f"; Exported At: {exported_at}",
        f"; Record Sets: {len(records)}",
        "",
        f"$ORIGIN {canonical_zone}.",
        f"$TTL {DEFAULT_TTL}",
        "",
    ]

    for name, record_type, ttl, values, comment in records:
        owner = f"{name}." if not name.endswith(".") else name
        if comment:
            clean_comment = comment.replace("\r", " ").replace("\n", " ").strip()
            lines.append(f"; {clean_comment}")
        for val in values:
            rdata = _format_bind_rdata_value(record_type, val)
            lines.append(f"{owner}\t{ttl}\tIN\t{record_type}\t{rdata}")

    lines.append("")
    return "\n".join(lines)
