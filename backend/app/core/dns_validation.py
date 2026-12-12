from __future__ import annotations

import ipaddress
import re
from typing import Literal
from urllib.parse import unquote, urlsplit

from app.core.domain import (
    is_ipv4_literal,
    normalize_domain_name,
    normalize_hosted_zone_name,
)

DnsRecordType = Literal["A", "AAAA", "CNAME", "TXT", "MX", "NS", "PTR", "SRV", "CAA"]
RoutingPolicy = Literal["simple"]

SUPPORTED_DNS_RECORD_TYPES: tuple[DnsRecordType, ...] = (
    "A",
    "AAAA",
    "CNAME",
    "TXT",
    "MX",
    "NS",
    "PTR",
    "SRV",
    "CAA",
)
SUPPORTED_CAA_TAGS = frozenset({"issue", "issuewild", "iodef"})

MIN_TTL = 0
MAX_TTL = 2_147_483_647
DEFAULT_TTL = 300
MAX_RECORD_VALUES = 100
MAX_TXT_CHUNK_BYTES = 255
MAX_TXT_TOTAL_BYTES = 4096
MAX_MAILTO_COMPONENT_LENGTH = 2048
MAX_MAILTO_DECODE_PASSES = 8

_STRICT_UINT_RE = re.compile(r"^(?:0|[1-9][0-9]*)$")
_CAA_RECORD_RE = re.compile(r"^\s*(\S+)\s+([A-Za-z0-9]+)\s+\"(.*)\"\s*$", re.DOTALL)
_CAA_PARAM_RE = re.compile(r"^[A-Za-z0-9-]+=\S+$")
_INVALID_PERCENT_ESCAPE_RE = re.compile(r"%(?![0-9A-Fa-f]{2})")
_FORBIDDEN_URI_CHARS = frozenset({"<", ">", '"', "`", "{", "}", "|", "\\", "^"})
_EMAIL_ATEXT_ATOM_RE = re.compile(r"^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+$")
_MAILTO_HNAME_RE = re.compile(r"^[A-Za-z0-9-]+$")


def validate_ttl(ttl: object) -> int:
    """Validate DNS record TTL as a strict integer within [0, 2147483647]."""
    if isinstance(ttl, bool) or not isinstance(ttl, int):
        raise ValueError("TTL must be an integer.")
    if ttl < MIN_TTL or ttl > MAX_TTL:
        raise ValueError(f"TTL must be between {MIN_TTL} and {MAX_TTL}.")
    return ttl


def _normalize_target_domain(raw: str, *, allow_underscores: bool = False) -> str:
    """Validate a DNS target domain name, rejecting IPv4 address literals."""
    if not isinstance(raw, str):
        raise ValueError("Target domain name must be a string.")
    if is_ipv4_literal(raw):
        raise ValueError(f"IPv4 address literal is not a valid DNS target domain: {raw!r}")
    return normalize_domain_name(
        raw,
        allow_wildcard=False,
        allow_underscores=allow_underscores,
    )


def resolve_record_name_for_zone(raw_name: str, zone_normalized_name: str) -> str:
    """Normalize a DNS record owner name and verify it belongs to the Hosted Zone.

    Supports ``@`` (as shorthand for the zone apex) as well as full FQDNs (with or
    without a single trailing dot), including leftmost ``*`` wildcards and ``_``
    service labels where valid.
    """
    if not isinstance(raw_name, str):
        raise ValueError("Record name must be a string.")

    stripped = raw_name.strip()
    if not stripped:
        raise ValueError("Record name must not be empty.")

    canonical_zone = normalize_hosted_zone_name(zone_normalized_name)

    if stripped == "@":
        return canonical_zone

    normalized = normalize_domain_name(
        stripped,
        allow_wildcard=True,
        allow_underscores=True,
    )

    if normalized != canonical_zone and not normalized.endswith(f".{canonical_zone}"):
        raise ValueError(
            f"Record name {normalized!r} must belong to hosted zone {canonical_zone!r}."
        )

    return normalized


def _parse_uint_in_range(token: str, *, field_name: str, minimum: int, maximum: int) -> int:
    if not _STRICT_UINT_RE.match(token):
        raise ValueError(
            f"{field_name} must be an unsigned integer between {minimum} and {maximum}."
        )
    value = int(token)
    if value < minimum or value > maximum:
        raise ValueError(f"{field_name} must be between {minimum} and {maximum}.")
    return value


def validate_a_value(raw: str) -> str:
    candidate = raw.strip()
    if not candidate:
        raise ValueError("A record value must not be empty.")
    try:
        addr = ipaddress.IPv4Address(candidate)
    except ipaddress.AddressValueError as exc:
        raise ValueError(f"Invalid IPv4 address for A record: {raw!r}") from exc
    return str(addr)


def validate_aaaa_value(raw: str) -> str:
    candidate = raw.strip()
    if not candidate or "%" in candidate:
        raise ValueError(f"Invalid IPv6 address for AAAA record: {raw!r}")
    try:
        addr = ipaddress.IPv6Address(candidate)
    except ipaddress.AddressValueError as exc:
        raise ValueError(f"Invalid IPv6 address for AAAA record: {raw!r}") from exc
    return str(addr)


def validate_cname_value(raw: str) -> str:
    try:
        return _normalize_target_domain(raw, allow_underscores=True)
    except ValueError as exc:
        raise ValueError(f"Invalid target domain name for CNAME record: {raw!r}") from exc


def validate_ns_value(raw: str) -> str:
    try:
        return _normalize_target_domain(raw, allow_underscores=False)
    except ValueError as exc:
        raise ValueError(f"Invalid nameserver domain name for NS record: {raw!r}") from exc


def validate_ptr_value(raw: str) -> str:
    try:
        return _normalize_target_domain(raw, allow_underscores=False)
    except ValueError as exc:
        raise ValueError(f"Invalid pointer target domain name for PTR record: {raw!r}") from exc


def validate_mx_value(raw: str) -> str:
    parts = raw.strip().split()
    if len(parts) != 2:
        raise ValueError("MX record value must have format '<priority> <mail-server-fqdn>'.")
    priority_token, target_token = parts
    priority = _parse_uint_in_range(
        priority_token,
        field_name="MX priority",
        minimum=0,
        maximum=65535,
    )
    try:
        target = _normalize_target_domain(target_token, allow_underscores=False)
    except ValueError as exc:
        raise ValueError(
            f"Invalid mail server domain name for MX record: {target_token!r}"
        ) from exc
    return f"{priority} {target}"


def validate_srv_value(raw: str) -> str:
    parts = raw.strip().split()
    if len(parts) != 4:
        raise ValueError(
            "SRV record value must have format '<priority> <weight> <port> <target-fqdn>'."
        )
    priority_token, weight_token, port_token, target_token = parts
    priority = _parse_uint_in_range(
        priority_token,
        field_name="SRV priority",
        minimum=0,
        maximum=65535,
    )
    weight = _parse_uint_in_range(
        weight_token,
        field_name="SRV weight",
        minimum=0,
        maximum=65535,
    )
    port = _parse_uint_in_range(
        port_token,
        field_name="SRV port",
        minimum=0,
        maximum=65535,
    )
    if target_token == ".":
        target = "."
    else:
        try:
            target = _normalize_target_domain(target_token, allow_underscores=False)
        except ValueError as exc:
            raise ValueError(
                f"Invalid target domain name for SRV record: {target_token!r}"
            ) from exc
    return f"{priority} {weight} {port} {target}"


def _encode_txt_chunk(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def _ensure_printable_ascii(text: str, *, context: str) -> None:
    for ch in text:
        code = ord(ch)
        if code < 0x20 or code > 0x7E:
            raise ValueError(f"{context} must contain only printable ASCII characters.")


def _parse_quoted_txt_chunks(stripped: str) -> list[str]:
    """Parse one or more whitespace-separated RFC 1035 double-quoted TXT chunks."""
    chunks: list[str] = []
    idx = 0
    length = len(stripped)

    while idx < length:
        while idx < length and stripped[idx].isspace():
            idx += 1
        if idx >= length:
            break
        if stripped[idx] != '"':
            raise ValueError("Quoted TXT record chunks must each be enclosed in double quotes.")
        idx += 1
        buf: list[str] = []
        closed = False

        while idx < length:
            ch = stripped[idx]
            if ch == '"':
                closed = True
                idx += 1
                break
            if ch == "\\":
                idx += 1
                if idx >= length:
                    raise ValueError("Unterminated escape sequence in TXT record value.")
                esc = stripped[idx]
                if esc in ('"', "\\"):
                    buf.append(esc)
                    idx += 1
                elif esc.isdigit() and idx + 2 < length and stripped[idx : idx + 3].isdigit():
                    octet = int(stripped[idx : idx + 3])
                    if octet < 0x20 or octet > 0x7E:
                        raise ValueError(
                            "TXT decimal escape sequences must decode to printable ASCII (032-126)."
                        )
                    buf.append(chr(octet))
                    idx += 3
                else:
                    raise ValueError(f"Unsupported escape sequence '\\{esc}' in TXT record value.")
            else:
                buf.append(ch)
                idx += 1

        if not closed:
            raise ValueError("Unclosed double quote in TXT record value.")

        if idx < length and not stripped[idx].isspace():
            raise ValueError("Adjacent TXT chunks must be separated by whitespace.")

        chunk = "".join(buf)
        _ensure_printable_ascii(chunk, context="TXT record chunk")
        chunk_bytes = len(chunk.encode("ascii"))
        if chunk_bytes == 0:
            raise ValueError("TXT record chunk must not be empty.")
        if chunk_bytes > MAX_TXT_CHUNK_BYTES:
            raise ValueError(
                f"Each TXT character-string chunk must not exceed {MAX_TXT_CHUNK_BYTES} bytes."
            )
        chunks.append(chunk)

    if not chunks:
        raise ValueError("TXT record value must not be empty.")

    total_bytes = sum(len(c.encode("ascii")) for c in chunks)
    if total_bytes > MAX_TXT_TOTAL_BYTES:
        raise ValueError(f"TXT record value must not exceed {MAX_TXT_TOTAL_BYTES} total bytes.")

    return chunks


def validate_txt_value(raw: str) -> str:
    """Validate and canonicalize a TXT record entry as RFC 1035 quoted character-string(s)."""
    if not isinstance(raw, str):
        raise ValueError("TXT record value must be a string.")

    stripped = raw.strip()
    if not stripped:
        raise ValueError("TXT record value must not be empty.")

    if stripped.startswith('"'):
        chunks = _parse_quoted_txt_chunks(stripped)
        return " ".join(_encode_txt_chunk(chunk) for chunk in chunks)

    _ensure_printable_ascii(stripped, context="TXT record value")
    raw_bytes = len(stripped.encode("ascii"))
    if raw_bytes > MAX_TXT_CHUNK_BYTES:
        raise ValueError(
            f"Unquoted TXT value exceeds {MAX_TXT_CHUNK_BYTES} bytes; "
            'split longer TXT values into space-separated quoted chunks ("chunk1" "chunk2").'
        )
    return _encode_txt_chunk(stripped)


def _validate_caa_issuer_value(inner: str) -> str:
    cleaned = inner.strip()
    if not cleaned:
        raise ValueError("CAA issue/issuewild value must not be empty (use ';' to disallow all).")
    if cleaned == ";":
        return ";"

    raw_segments = cleaned.split(";")
    if any(not seg.strip() for seg in raw_segments):
        raise ValueError("CAA issue/issuewild value contains an empty semicolon-separated segment.")

    domain_part = raw_segments[0].strip()
    param_parts = [seg.strip() for seg in raw_segments[1:]]

    try:
        normalized_domain = _normalize_target_domain(domain_part, allow_underscores=False)
    except ValueError as exc:
        raise ValueError(f"Invalid CA domain in CAA record: {domain_part!r}") from exc

    for param in param_parts:
        if not _CAA_PARAM_RE.match(param):
            raise ValueError(f"Invalid CAA parameter syntax: {param!r}")

    if param_parts:
        joined_params = "; ".join(param_parts)
        return f"{normalized_domain}; {joined_params}"
    return normalized_domain


def _validate_http_uri_authority(netloc: str) -> str:
    """Validate an RFC 3986 HTTP(S) host[:port] authority (DNS name, IPv4, or bracketed IPv6)."""
    if not netloc or "@" in netloc or netloc.endswith(":"):
        raise ValueError("CAA iodef HTTP(S) URI must contain a valid host authority.")

    port: int | None = None
    if netloc.startswith("["):
        close_idx = netloc.find("]")
        if close_idx == -1:
            raise ValueError("Unclosed IPv6 bracket in CAA iodef URI authority.")
        ipv6_body = netloc[1:close_idx]
        if not ipv6_body or "%" in ipv6_body:
            raise ValueError("Invalid IPv6 host in CAA iodef URI authority.")
        try:
            ipv6_addr = ipaddress.IPv6Address(ipv6_body)
        except ipaddress.AddressValueError as exc:
            raise ValueError(f"Invalid IPv6 literal in CAA iodef URI: {ipv6_body!r}") from exc

        rest = netloc[close_idx + 1 :]
        if rest:
            if not rest.startswith(":"):
                raise ValueError("Malformed port separator after IPv6 host in CAA iodef URI.")
            port = _parse_uint_in_range(
                rest[1:],
                field_name="URI port",
                minimum=1,
                maximum=65535,
            )
        canonical_host = f"[{ipv6_addr}]"
    else:
        if "[" in netloc or "]" in netloc:
            raise ValueError("Malformed brackets in CAA iodef URI authority.")
        if netloc.count(":") > 1:
            raise ValueError("IPv6 host in CAA iodef URI must be enclosed in brackets.")
        if ":" in netloc:
            raw_host, port_token = netloc.split(":", 1)
            port = _parse_uint_in_range(
                port_token,
                field_name="URI port",
                minimum=1,
                maximum=65535,
            )
        else:
            raw_host = netloc

        if not raw_host:
            raise ValueError("CAA iodef HTTP(S) URI must include a valid host.")

        stripped_host = raw_host[:-1] if raw_host.endswith(".") else raw_host
        host_labels = stripped_host.split(".")
        if all(lbl.isdigit() for lbl in host_labels if lbl):
            # All-numeric dotted host must be a strict 4-octet IPv4 literal (no trailing dot).
            if raw_host.endswith("."):
                raise ValueError(f"Invalid IPv4 URI authority in CAA iodef record: {raw_host!r}")
            try:
                ipv4_addr = ipaddress.IPv4Address(raw_host)
            except ipaddress.AddressValueError as exc:
                raise ValueError(
                    f"Malformed IPv4 URI authority in CAA iodef record: {raw_host!r}"
                ) from exc
            canonical_host = str(ipv4_addr)
        else:
            try:
                canonical_host = normalize_domain_name(
                    raw_host,
                    allow_wildcard=False,
                    allow_underscores=False,
                    min_labels=1,
                )
            except ValueError as exc:
                raise ValueError(
                    f"CAA iodef HTTP(S) URI contains an invalid hostname: {raw_host!r}"
                ) from exc

    return f"{canonical_host}:{port}" if port is not None else canonical_host


def _validate_mailto_recipient(recipient: str) -> tuple[str, str]:
    """Validate an RFC 6068 mailto addr-spec (dot-atom local-part and DNS domain)."""
    if recipient.count("@") != 1:
        raise ValueError("CAA iodef mailto: URI must include a single valid email address.")
    local_part, domain_part = recipient.split("@", 1)
    if not local_part or not domain_part or "%" in domain_part:
        raise ValueError("CAA iodef mailto: URI must include a valid email address.")

    decoded_local = unquote(local_part)
    if not decoded_local or len(decoded_local.encode("utf-8")) > 64:
        raise ValueError("CAA iodef mailto: local-part must be 1 to 64 bytes.")

    atoms = decoded_local.split(".")
    if any(not atom or not _EMAIL_ATEXT_ATOM_RE.match(atom) for atom in atoms):
        raise ValueError("CAA iodef mailto: local-part contains invalid email syntax.")

    normalized_domain = _normalize_target_domain(domain_part, allow_underscores=False)
    return local_part, normalized_domain


def _reject_control_chars_in_mailto_component(raw_component: str, *, label: str) -> None:
    """Reject oversized, overly nested, or control-character-bearing mailto components.

    Enforces ``MAX_MAILTO_COMPONENT_LENGTH`` (2048 characters) and at most
    ``MAX_MAILTO_DECODE_PASSES`` (8) effective percent-decoding passes, checking for
    ASCII control characters (0x00-0x1F and 0x7F) on the raw input and after every
    pass. Total work is strictly linear in input length.
    """
    if len(raw_component) > MAX_MAILTO_COMPONENT_LENGTH:
        raise ValueError(
            f"CAA iodef mailto: {label} exceeds maximum length of "
            f"{MAX_MAILTO_COMPONENT_LENGTH} characters."
        )

    current = raw_component
    for _pass in range(MAX_MAILTO_DECODE_PASSES + 1):
        for ch in current:
            code = ord(ch)
            if code < 0x20 or code == 0x7F:
                raise ValueError(
                    f"CAA iodef mailto: {label} must not contain CR, LF, or control characters."
                )
        next_decoded = unquote(current)
        if next_decoded == current:
            return
        current = next_decoded

    raise ValueError(
        f"CAA iodef mailto: {label} exceeds maximum percent-encoding depth of "
        f"{MAX_MAILTO_DECODE_PASSES}."
    )


def _validate_caa_iodef_value(inner: str) -> str:
    cleaned = inner.strip()
    if not cleaned or any(ch.isspace() or ch in _FORBIDDEN_URI_CHARS for ch in cleaned):
        raise ValueError("CAA iodef value must be a valid mailto:, http://, or https:// URI.")

    if _INVALID_PERCENT_ESCAPE_RE.search(cleaned):
        raise ValueError("CAA iodef URI contains an invalid percent-escape sequence.")

    parsed = urlsplit(cleaned)
    scheme = parsed.scheme.lower()
    if scheme in ("http", "https"):
        if parsed.username is not None or parsed.password is not None:
            raise ValueError("CAA iodef HTTP(S) URI must not contain userinfo credentials.")

        authority = _validate_http_uri_authority(parsed.netloc)
        rebuilt = f"{scheme}://{authority}{parsed.path}"
        if parsed.query:
            rebuilt = f"{rebuilt}?{parsed.query}"
        if parsed.fragment:
            rebuilt = f"{rebuilt}#{parsed.fragment}"
        return rebuilt

    if scheme == "mailto":
        if parsed.netloc or parsed.fragment:
            raise ValueError("CAA iodef mailto: URI must not include an authority or fragment.")
        local_part, normalized_domain = _validate_mailto_recipient(parsed.path.strip())
        rebuilt = f"mailto:{local_part}@{normalized_domain}"
        if parsed.query:
            for param in parsed.query.split("&"):
                if "=" not in param:
                    raise ValueError(
                        "CAA iodef mailto: query parameters must use key=value syntax."
                    )
                hname, hval = param.split("=", 1)
                _reject_control_chars_in_mailto_component(hname, label="header name")
                if not _MAILTO_HNAME_RE.match(hname):
                    raise ValueError(f"Invalid mailto: header parameter name: {hname!r}")
                _reject_control_chars_in_mailto_component(hval, label="header value")
            rebuilt = f"{rebuilt}?{parsed.query}"
        return rebuilt

    raise ValueError("CAA iodef value must use scheme 'mailto', 'http', or 'https'.")


def validate_caa_value(raw: str) -> str:
    """Validate and canonicalize a CAA record value: ``<flags> <tag> "<value>"``."""
    match = _CAA_RECORD_RE.match(raw)
    if not match:
        raise ValueError("CAA record value must have format '<flags> <tag> \"<value>\"'.")

    flags_token, tag_token, raw_inner = match.groups()
    flags = _parse_uint_in_range(
        flags_token,
        field_name="CAA flags",
        minimum=0,
        maximum=255,
    )

    tag = tag_token.lower()
    if tag not in SUPPORTED_CAA_TAGS:
        supported = ", ".join(sorted(SUPPORTED_CAA_TAGS))
        raise ValueError(f"Unsupported CAA tag {tag_token!r}; expected one of: {supported}.")

    idx = 0
    buf: list[str] = []
    while idx < len(raw_inner):
        ch = raw_inner[idx]
        if ch == '"':
            raise ValueError("Unescaped double quote inside CAA record value.")
        if ch == "\\":
            idx += 1
            if idx >= len(raw_inner):
                raise ValueError("Unterminated escape sequence in CAA record value.")
            esc = raw_inner[idx]
            if esc in ('"', "\\"):
                buf.append(esc)
                idx += 1
            else:
                raise ValueError(f"Unsupported escape sequence '\\{esc}' in CAA record value.")
        else:
            buf.append(ch)
            idx += 1

    decoded_inner = "".join(buf)
    _ensure_printable_ascii(decoded_inner, context="CAA value")

    if tag in ("issue", "issuewild"):
        canonical_inner = _validate_caa_issuer_value(decoded_inner)
    else:
        canonical_inner = _validate_caa_iodef_value(decoded_inner)

    escaped_inner = canonical_inner.replace("\\", "\\\\").replace('"', '\\"')
    return f'{flags} {tag} "{escaped_inner}"'


_VALIDATORS_BY_TYPE = {
    "A": validate_a_value,
    "AAAA": validate_aaaa_value,
    "CNAME": validate_cname_value,
    "TXT": validate_txt_value,
    "MX": validate_mx_value,
    "NS": validate_ns_value,
    "PTR": validate_ptr_value,
    "SRV": validate_srv_value,
    "CAA": validate_caa_value,
}


def validate_record_values(record_type: DnsRecordType, raw_values: list[str]) -> list[str]:
    """Validate and canonicalize a list of DNS record values for the given record type."""
    if not isinstance(raw_values, list) or len(raw_values) == 0:
        raise ValueError("At least one DNS record value must be provided.")
    if len(raw_values) > MAX_RECORD_VALUES:
        raise ValueError(f"A DNS record set cannot exceed {MAX_RECORD_VALUES} values.")
    if record_type == "CNAME" and len(raw_values) != 1:
        raise ValueError("CNAME records must contain exactly one target domain value.")

    validator = _VALIDATORS_BY_TYPE.get(record_type)
    if validator is None:
        raise ValueError(f"Unsupported DNS record type: {record_type!r}")

    canonical_values: list[str] = []
    seen: set[str] = set()
    for item in raw_values:
        if not isinstance(item, str):
            raise ValueError("Each DNS record value must be a string.")
        canonical = validator(item)
        if canonical in seen:
            raise ValueError(f"Duplicate value {canonical!r} in DNS record set.")
        seen.add(canonical)
        canonical_values.append(canonical)

    return canonical_values
