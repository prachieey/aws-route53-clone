from __future__ import annotations

import hashlib
import hmac
import secrets

PBKDF2_ALGORITHM = "pbkdf2_sha256"
MIN_LEGACY_PBKDF2_ITERATIONS = 1
MIN_PBKDF2_ITERATIONS = 100_000
MAX_PBKDF2_ITERATIONS = 2_000_000
DEFAULT_PBKDF2_ITERATIONS = 600_000
SALT_BYTES = 16
DIGEST_BYTES = 32
SESSION_TOKEN_BYTES = 32
_DUMMY_SALT = b"\x00" * SALT_BYTES


def hash_password(password: str, *, iterations: int = DEFAULT_PBKDF2_ITERATIONS) -> str:
    """Hash a plaintext password using PBKDF2-HMAC-SHA256 with a random 16-byte salt."""
    if not password:
        raise ValueError("Password must not be empty.")
    if not (MIN_PBKDF2_ITERATIONS <= iterations <= MAX_PBKDF2_ITERATIONS):
        raise ValueError(
            f"PBKDF2 iterations must be between {MIN_PBKDF2_ITERATIONS} and "
            f"{MAX_PBKDF2_ITERATIONS}."
        )
    salt = secrets.token_bytes(SALT_BYTES)
    derived_key = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        iterations,
    )
    return f"{PBKDF2_ALGORITHM}${iterations}${salt.hex()}${derived_key.hex()}"


def _parse_pbkdf2_hash(stored_hash: str) -> tuple[int, bytes, bytes] | None:
    """Validate and parse a complete PBKDF2-SHA256 hash string.

    Returns ``(iterations, salt, expected_key)`` only when the entire structure
    is valid:
    - algorithm is ``pbkdf2_sha256``
    - iteration count is within ``[MIN_LEGACY_PBKDF2_ITERATIONS, MAX_PBKDF2_ITERATIONS]``
      (preserving backward compatibility for existing positive legacy hashes while
      preventing zero, negative, or unbounded values)
    - salt decodes to exactly ``SALT_BYTES`` (16 bytes)
    - digest decodes to exactly ``DIGEST_BYTES`` (32 bytes)

    Returns ``None`` for any malformed or out-of-range hash so callers never
    trigger ``OverflowError`` or unbounded CPU work.
    """
    if not stored_hash:
        return None

    parts = stored_hash.split("$")
    if len(parts) != 4:
        return None

    algorithm, iterations_str, salt_hex, expected_hex = parts
    if algorithm != PBKDF2_ALGORITHM:
        return None

    try:
        iterations = int(iterations_str)
        if not (MIN_LEGACY_PBKDF2_ITERATIONS <= iterations <= MAX_PBKDF2_ITERATIONS):
            return None
        salt = bytes.fromhex(salt_hex)
        expected_key = bytes.fromhex(expected_hex)
    except ValueError:
        return None

    if len(salt) != SALT_BYTES or len(expected_key) != DIGEST_BYTES:
        return None

    return iterations, salt, expected_key


def extract_pbkdf2_iterations(stored_hash: str) -> int | None:
    """Extract the PBKDF2 iteration count from a valid stored hash, or None if malformed."""
    parsed = _parse_pbkdf2_hash(stored_hash)
    return parsed[0] if parsed is not None else None


def needs_password_rehash(stored_hash: str, *, target_iterations: int) -> bool:
    """Return True if a valid stored hash uses fewer PBKDF2 iterations than target_iterations."""
    stored_iterations = extract_pbkdf2_iterations(stored_hash)
    if stored_iterations is None:
        return False
    return stored_iterations < target_iterations


def run_dummy_pbkdf2(password: str, *, iterations: int) -> None:
    """Execute a bounded dummy PBKDF2-HMAC-SHA256 derivation for timing equalization."""
    if iterations <= 0:
        return
    bounded_iterations = min(iterations, MAX_PBKDF2_ITERATIONS)
    hashlib.pbkdf2_hmac(
        "sha256",
        (password or "dummy-timing-guard").encode("utf-8"),
        _DUMMY_SALT,
        bounded_iterations,
    )


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored PBKDF2 hash in constant time."""
    if not password:
        return False

    parsed = _parse_pbkdf2_hash(stored_hash)
    if parsed is None:
        return False

    iterations, salt, expected_key = parsed
    derived_key = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        iterations,
    )
    return hmac.compare_digest(derived_key, expected_key)


def verify_password_equalized(
    password: str,
    stored_hash: str,
    *,
    target_iterations: int,
) -> bool:
    """Verify a password while guaranteeing at least ``target_iterations`` of PBKDF2 work.

    Validates the complete stored hash structure (including legacy/stored iterations
    in ``[MIN_LEGACY_PBKDF2_ITERATIONS, MAX_PBKDF2_ITERATIONS]``, 16-byte salt, and
    32-byte digest) before crediting any embedded iteration count. Newly generated
    hashes continue to enforce ``MIN_PBKDF2_ITERATIONS``. Malformed or out-of-range
    hashes execute bounded dummy work at ``target_iterations`` and return ``False``.
    Valid higher-iteration hashes within the supported range are never weakened or
    downgraded.
    """
    safe_target = max(MIN_PBKDF2_ITERATIONS, min(target_iterations, MAX_PBKDF2_ITERATIONS))
    parsed = _parse_pbkdf2_hash(stored_hash)
    if parsed is None or not password:
        run_dummy_pbkdf2(password, iterations=safe_target)
        return False

    stored_iterations = parsed[0]
    is_valid = verify_password(password, stored_hash)

    remaining = safe_target - stored_iterations
    if remaining > 0:
        run_dummy_pbkdf2(password, iterations=remaining)

    return is_valid


def generate_session_token() -> str:
    """Generate a cryptographically secure URL-safe session token."""
    return secrets.token_urlsafe(SESSION_TOKEN_BYTES)


def hash_session_token(raw_token: str) -> str:
    """Compute the SHA-256 hex digest of a raw session token for database storage."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
