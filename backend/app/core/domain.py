from __future__ import annotations

import re

_HOSTNAME_LABEL_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")
_RECORD_LABEL_RE = re.compile(r"^[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?$")
_MAX_FQDN_LENGTH = 253
_MAX_LABEL_LENGTH = 63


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
    whitespace, oversized labels, or invalid characters.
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


def is_valid_hosted_zone_fqdn(value: object) -> int:
    """SQLite deterministic UDF returning 1 iff value is a canonical HostedZone FQDN."""
    if not isinstance(value, str):
        return 0
    try:
        canonical = normalize_domain_name(value, allow_wildcard=False, allow_underscores=False)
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
