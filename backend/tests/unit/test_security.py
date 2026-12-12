from __future__ import annotations

import hashlib

import pytest

from app.core.security import (
    MAX_PBKDF2_ITERATIONS,
    MIN_LEGACY_PBKDF2_ITERATIONS,
    MIN_PBKDF2_ITERATIONS,
    PBKDF2_ALGORITHM,
    extract_pbkdf2_iterations,
    generate_session_token,
    hash_password,
    hash_session_token,
    needs_password_rehash,
    verify_password,
    verify_password_equalized,
)


def test_hash_password_produces_salted_non_plaintext_digest() -> None:
    password = "SuperSecretPassword!99"
    first = hash_password(password, iterations=100_000)
    second = hash_password(password, iterations=100_000)

    assert password not in first
    assert first.startswith(f"{PBKDF2_ALGORITHM}$100000$")
    assert first != second
    assert verify_password(password, first) is True
    assert verify_password(password, second) is True
    assert verify_password("WrongPassword!99", first) is False


def test_hash_password_rejects_empty_password() -> None:
    with pytest.raises(ValueError, match="Password must not be empty"):
        hash_password("", iterations=100_000)


@pytest.mark.parametrize(
    "bad_iterations",
    [0, -1, MIN_PBKDF2_ITERATIONS - 1, MAX_PBKDF2_ITERATIONS + 1, 10**20],
)
def test_hash_password_rejects_out_of_range_iterations(bad_iterations: int) -> None:
    with pytest.raises(ValueError, match="PBKDF2 iterations must be between"):
        hash_password("ValidPassword!1", iterations=bad_iterations)


@pytest.mark.parametrize(
    "malformed_hash",
    [
        "",
        "not-a-valid-hash",
        "sha256$100000$abcd$ef01",
        f"{PBKDF2_ALGORITHM}$0$abcd$ef01",
        f"{PBKDF2_ALGORITHM}$-5$abcd$ef01",
        f"{PBKDF2_ALGORITHM}$100000$not-hex$ef01",
    ],
)
def test_verify_password_handles_malformed_hashes_safely(malformed_hash: str) -> None:
    assert verify_password("anything", malformed_hash) is False


def test_session_token_generation_and_hashing() -> None:
    token_a = generate_session_token()
    token_b = generate_session_token()

    assert len(token_a) >= 32
    assert token_a != token_b

    hash_a = hash_session_token(token_a)
    assert len(hash_a) == 64
    assert hash_a != token_a
    assert hash_a == hash_session_token(token_a)
    assert hash_a != hash_session_token(token_b)


def test_verify_password_equalized_matches_target_iterations_for_old_hashes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    old_hash = hash_password("LegacyPassword!1", iterations=100_000)
    assert extract_pbkdf2_iterations(old_hash) == 100_000
    assert needs_password_rehash(old_hash, target_iterations=250_000) is True
    assert needs_password_rehash(old_hash, target_iterations=100_000) is False

    real_pbkdf2 = hashlib.pbkdf2_hmac
    recorded_iterations: list[int] = []

    def tracking_pbkdf2(
        hash_name: str, password: bytes, salt: bytes, iterations: int, dklen: int | None = None
    ) -> bytes:
        recorded_iterations.append(iterations)
        return real_pbkdf2(hash_name, password, salt, iterations, dklen)

    monkeypatch.setattr(hashlib, "pbkdf2_hmac", tracking_pbkdf2)

    assert (
        verify_password_equalized("LegacyPassword!1", old_hash, target_iterations=250_000) is True
    )
    assert recorded_iterations == [100_000, 150_000]
    assert sum(recorded_iterations) == 250_000

    recorded_iterations.clear()
    assert (
        verify_password_equalized("WrongPassword!1", old_hash, target_iterations=250_000) is False
    )
    assert sum(recorded_iterations) == 250_000

    # Hashes with higher iteration counts are preserved without weakening or extra dummy work.
    recorded_iterations.clear()
    assert verify_password_equalized("LegacyPassword!1", old_hash, target_iterations=50_000) is True
    assert recorded_iterations == [100_000]


@pytest.mark.parametrize(
    "bad_iterations_str",
    [
        "0",
        "-5",
        str(MAX_PBKDF2_ITERATIONS + 1),
        str(10**20),
        str(2**64),
    ],
)
def test_verify_password_equalized_rejects_out_of_range_stored_iterations_safely(
    bad_iterations_str: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    stored_hash = f"{PBKDF2_ALGORITHM}${bad_iterations_str}${'aa' * 16}${'bb' * 32}"
    target_iterations = 250_000
    assert extract_pbkdf2_iterations(stored_hash) is None

    real_pbkdf2 = hashlib.pbkdf2_hmac
    recorded: list[int] = []

    def tracking_pbkdf2(
        hash_name: str, password: bytes, salt: bytes, iterations: int, dklen: int | None = None
    ) -> bytes:
        recorded.append(iterations)
        return real_pbkdf2(hash_name, password, salt, iterations, dklen)

    monkeypatch.setattr(hashlib, "pbkdf2_hmac", tracking_pbkdf2)

    assert (
        verify_password_equalized("AnyPassword!1", stored_hash, target_iterations=target_iterations)
        is False
    )
    assert recorded == [target_iterations]


def test_supported_iteration_boundaries_are_accepted(monkeypatch: pytest.MonkeyPatch) -> None:
    legacy_min_hash = f"{PBKDF2_ALGORITHM}${MIN_LEGACY_PBKDF2_ITERATIONS}${'aa' * 16}${'bb' * 32}"
    min_hash = f"{PBKDF2_ALGORITHM}${MIN_PBKDF2_ITERATIONS}${'aa' * 16}${'bb' * 32}"
    max_hash = f"{PBKDF2_ALGORITHM}${MAX_PBKDF2_ITERATIONS}${'aa' * 16}${'bb' * 32}"
    assert extract_pbkdf2_iterations(legacy_min_hash) == MIN_LEGACY_PBKDF2_ITERATIONS
    assert extract_pbkdf2_iterations(min_hash) == MIN_PBKDF2_ITERATIONS
    assert extract_pbkdf2_iterations(max_hash) == MAX_PBKDF2_ITERATIONS

    recorded: list[int] = []

    def stub_pbkdf2(
        _hash_name: str, _password: bytes, _salt: bytes, iterations: int, _dklen: int | None = None
    ) -> bytes:
        recorded.append(iterations)
        return b"\x00" * 32

    monkeypatch.setattr(hashlib, "pbkdf2_hmac", stub_pbkdf2)

    verify_password_equalized("Pass!1", max_hash, target_iterations=250_000)
    assert recorded == [MAX_PBKDF2_ITERATIONS]


def test_legacy_hash_below_new_minimum_is_verifiable_and_equalized(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    salt = bytes.fromhex("11" * 16)
    legacy_iters = 10_000
    digest = hashlib.pbkdf2_hmac("sha256", b"OldLegacyPass!1", salt, legacy_iters)
    legacy_hash = f"{PBKDF2_ALGORITHM}${legacy_iters}${salt.hex()}${digest.hex()}"

    assert extract_pbkdf2_iterations(legacy_hash) == legacy_iters
    assert needs_password_rehash(legacy_hash, target_iterations=250_000) is True

    real_pbkdf2 = hashlib.pbkdf2_hmac
    recorded: list[int] = []

    def tracking_pbkdf2(
        hash_name: str, password: bytes, salt_b: bytes, iterations: int, dklen: int | None = None
    ) -> bytes:
        recorded.append(iterations)
        return real_pbkdf2(hash_name, password, salt_b, iterations, dklen)

    monkeypatch.setattr(hashlib, "pbkdf2_hmac", tracking_pbkdf2)

    assert (
        verify_password_equalized("OldLegacyPass!1", legacy_hash, target_iterations=250_000) is True
    )
    assert recorded == [10_000, 240_000]
    assert sum(recorded) == 250_000

    recorded.clear()
    assert (
        verify_password_equalized("WrongLegacyPass!", legacy_hash, target_iterations=250_000)
        is False
    )
    assert recorded == [10_000, 240_000]
    assert sum(recorded) == 250_000


@pytest.mark.parametrize("salt_hex", ["", "aa", "aa" * 15, "aa" * 17, "aa" * 32])
def test_verify_password_equalized_rejects_non_16_byte_salts(
    salt_hex: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    stored_hash = f"{PBKDF2_ALGORITHM}$100000${salt_hex}${'bb' * 32}"
    target_iterations = 250_000
    assert extract_pbkdf2_iterations(stored_hash) is None

    real_pbkdf2 = hashlib.pbkdf2_hmac
    recorded: list[int] = []

    def tracking_pbkdf2(
        hash_name: str, password: bytes, salt: bytes, iterations: int, dklen: int | None = None
    ) -> bytes:
        recorded.append(iterations)
        return real_pbkdf2(hash_name, password, salt, iterations, dklen)

    monkeypatch.setattr(hashlib, "pbkdf2_hmac", tracking_pbkdf2)

    assert (
        verify_password_equalized("AnyPassword!1", stored_hash, target_iterations=target_iterations)
        is False
    )
    assert recorded == [target_iterations]


@pytest.mark.parametrize(
    "malformed_hash",
    [
        f"{PBKDF2_ALGORITHM}$100000$not-hex${'ab' * 32}",
        f"{PBKDF2_ALGORITHM}$100000${'cd' * 16}$not-hex",
        f"{PBKDF2_ALGORITHM}$100000${'cd' * 16}$abcd",
        f"{PBKDF2_ALGORITHM}$50000$not-hex$zz",
        f"{PBKDF2_ALGORITHM}$900000$not-hex$zz",
        "sha256$900000$abcd$ef01",
        "completely-malformed",
    ],
)
def test_verify_password_equalized_runs_full_target_work_for_malformed_hashes(
    malformed_hash: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    target_iterations = 250_000
    assert extract_pbkdf2_iterations(malformed_hash) is None

    real_pbkdf2 = hashlib.pbkdf2_hmac
    recorded_iterations: list[int] = []

    def tracking_pbkdf2(
        hash_name: str, password: bytes, salt: bytes, iterations: int, dklen: int | None = None
    ) -> bytes:
        recorded_iterations.append(iterations)
        return real_pbkdf2(hash_name, password, salt, iterations, dklen)

    monkeypatch.setattr(hashlib, "pbkdf2_hmac", tracking_pbkdf2)

    result = verify_password_equalized(
        "AnyPassword!1",
        malformed_hash,
        target_iterations=target_iterations,
    )
    assert result is False
    assert recorded_iterations == [target_iterations]
    assert sum(recorded_iterations) == target_iterations
