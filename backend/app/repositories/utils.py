from __future__ import annotations


def escape_like(value: str) -> str:
    """Escape SQL LIKE wildcards so search terms match literally."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
