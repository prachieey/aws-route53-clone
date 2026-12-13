from __future__ import annotations

import hashlib
import ipaddress
import json
import re

_HOSTNAME_LABEL_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")
_RECORD_LABEL_RE = re.compile(r"^[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?$")
_MAX_FQDN_LENGTH = 253
_MAX_LABEL_LENGTH = 63
_MAX_VALUES_JSON_ITEMS = 100
_ROUTE53_NS_TLDS = ("com", "net", "org", "co.uk")


def is_ipv4_literal(value: str) -> bool:
    """Return True if value (with optional trailing dot) is an IPv4 address literal."""
    candidate = value.strip()
    if candidate.endswith(".") and not candidate.endswith(".."):
        candidate = candidate[:-1]
    try:
        ipaddress.IPv4Address(candidate)
    except ipaddress.AddressValueError:
        return False
    return True


def normalize_domain_name(
    name: str,
    *,
    allow_wildcard: bool = False,
    allow_underscores: bool = False,
    min_labels: int = 2,
) -> str:
    """Validate and normalize an FQDN to canonical lowercase without a trailing dot.

    Allows at most one trailing dot (standard FQDN notation). Rejects malformed names
    such as multiple trailing dots (``example.com...``), consecutive dots, leading dots,
    whitespace, oversized labels, or invalid characters. Preserves private domain names
    with numeric final labels (such as ``corp.123``).
    """
    if not isinstance(name, str):
        raise ValueError("Domain name must be a string.")

    candidate = name.strip()
    if not candidate:
        raise ValueError("Domain name must not be empty.")

    if candidate.endswith(".."):
        raise ValueError(f"Malformed domain name: {name!r}")

    if candidate.endswith("."):
        candidate = candidate[:-1]

    candidate = candidate.lower()
    if not candidate or len(candidate) > _MAX_FQDN_LENGTH:
        raise ValueError(f"Invalid domain name length: {name!r}")

    labels = candidate.split(".")
    if len(labels) < min_labels:
        raise ValueError(f"Domain name must be a valid FQDN: {name!r}")

    label_re = _RECORD_LABEL_RE if allow_underscores else _HOSTNAME_LABEL_RE
    for idx, label in enumerate(labels):
        if not label or len(label) > _MAX_LABEL_LENGTH:
            raise ValueError(f"Malformed label in domain name: {name!r}")
        if allow_wildcard and idx == 0 and label == "*":
            continue
        if not label_re.match(label):
            raise ValueError(f"Invalid characters in domain label: {name!r}")

    return candidate


def normalize_hosted_zone_name(name: str) -> str:
    """Validate and normalize a HostedZone FQDN, rejecting IPv4 address literals."""
    if not isinstance(name, str):
        raise ValueError("Domain name must be a string.")
    if is_ipv4_literal(name):
        raise ValueError(f"IPv4 address literal is not a valid Hosted Zone domain: {name!r}")
    return normalize_domain_name(name, allow_wildcard=False, allow_underscores=False)


def validate_values_json_payload(raw: object) -> str:
    """Validate that values_json is a JSON array of 1..100 non-empty string values."""
    if not isinstance(raw, str):
        raise ValueError("DnsRecord values_json must be a JSON string.")
    try:
        parsed = json.loads(raw)
    except (TypeError, ValueError) as exc:
        raise ValueError("DnsRecord values_json must be valid JSON.") from exc

    if not isinstance(parsed, list) or len(parsed) == 0 or len(parsed) > _MAX_VALUES_JSON_ITEMS:
        raise ValueError(
            f"DnsRecord values_json must be a JSON array of 1 to {_MAX_VALUES_JSON_ITEMS} items."
        )

    for item in parsed:
        if not isinstance(item, str) or not item.strip():
            raise ValueError("Every element in DnsRecord values_json must be a non-empty string.")

    return raw


def is_valid_hosted_zone_fqdn(value: object) -> int:
    """SQLite deterministic UDF returning 1 iff value is a canonical HostedZone FQDN."""
    if not isinstance(value, str):
        return 0
    try:
        canonical = normalize_hosted_zone_name(value)
    except ValueError:
        return 0
    return 1 if value == canonical else 0


def is_valid_dns_record_fqdn(value: object) -> int:
    """SQLite deterministic UDF returning 1 iff value is a canonical DnsRecord FQDN."""
    if not isinstance(value, str):
        return 0
    try:
        canonical = normalize_domain_name(value, allow_wildcard=True, allow_underscores=True)
    except ValueError:
        return 0
    return 1 if value == canonical else 0


def is_valid_dns_values_json(value: object) -> int:
    """SQLite deterministic UDF returning 1 iff value is a valid values_json array."""
    try:
        validate_values_json_payload(value)
    except ValueError:
        return 0
    return 1


def generate_hosted_zone_nameservers(zone_id: str) -> list[str]:
    """Generate 4 deterministic, Route 53-style simulated authoritative nameservers for a zone ID.

    Produces one nameserver per classic Route 53 delegation TLD (``.com``, ``.net``, ``.org``,
    ``.co.uk``) using SHA-256 of ``zone_id`` so the assignment is stable, reproducible during
    migrations, and independent of ``dns_records``.
    """
    digest = hashlib.sha256(f"route53-delegation-set:{zone_id}".encode()).digest()
    nameservers: list[str] = []
    for idx, tld in enumerate(_ROUTE53_NS_TLDS):
        # Use 3 distinct bytes per nameserver to derive ns-<1..2047>.awsdns-<00..63>.<tld>
        offset = idx * 3
        raw_ns = (digest[offset] << 8) | digest[offset + 1]
        ns_num = (raw_ns % 2047) + 1
        dns_num = digest[offset + 2] % 64
        nameservers.append(f"ns-{ns_num}.awsdns-{dns_num:02d}.{tld}")
    return nameservers


def deserialize_hosted_zone_nameservers(raw: str) -> list[str]:
    """Parse and validate a persisted hosted_zones.nameservers_json payload."""
    try:
        parsed = json.loads(raw)
    except (TypeError, ValueError) as exc:
        raise ValueError("HostedZone nameservers_json must be valid JSON.") from exc

    if not isinstance(parsed, list) or len(parsed) == 0:
        raise ValueError("HostedZone nameservers_json must be a non-empty JSON array.")

    result: list[str] = []
    for item in parsed:
        if not isinstance(item, str) or not item.strip():
            raise ValueError("Each hosted zone nameserver must be a non-empty string.")
        result.append(normalize_domain_name(item, allow_wildcard=False, allow_underscores=False))
    return result
