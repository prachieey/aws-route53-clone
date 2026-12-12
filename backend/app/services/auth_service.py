from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.exceptions import AppError
from app.core.security import (
    generate_session_token,
    hash_password,
    hash_session_token,
    needs_password_rehash,
    run_dummy_pbkdf2,
    verify_password_equalized,
)
from app.db.models import User, ensure_utc, utc_now
from app.repositories.session_repository import SessionRepository
from app.repositories.user_repository import UserRepository


class AuthService:
    """Business logic for credential verification and server-side session lifecycle."""

    def __init__(self, db: Session, settings: Settings) -> None:
        self._db = db
        self._users = UserRepository(db)
        self._sessions = SessionRepository(db)
        self._settings = settings

    def register(
        self,
        *,
        email: str,
        full_name: str,
        password: str,
    ) -> tuple[User, str, datetime]:
        password_hash = hash_password(password, iterations=self._settings.pbkdf2_iterations)
        now = utc_now()
        raw_token = generate_session_token()
        token_hash = hash_session_token(raw_token)
        expires_at = now + timedelta(hours=self._settings.session_ttl_hours)

        try:
            user = self._users.create(
                email=email,
                full_name=full_name,
                password_hash=password_hash,
                commit=False,
            )
            self._sessions.delete_expired(now, commit=False)
            self._sessions.create(
                user_id=user.id,
                token_hash=token_hash,
                expires_at=expires_at,
                commit=False,
            )
            self._db.commit()
            self._db.refresh(user)
        except IntegrityError as exc:
            self._db.rollback()
            raise AppError(
                code="EMAIL_ALREADY_REGISTERED",
                message="An account with this email already exists.",
                status_code=409,
            ) from exc
        except Exception:
            self._db.rollback()
            raise

        return user, raw_token, expires_at

    def login(self, *, email: str, password: str) -> tuple[User, str, datetime]:
        target_iterations = self._settings.pbkdf2_iterations
        user = self._users.get_by_email(email)
        if user is None:
            run_dummy_pbkdf2(password, iterations=target_iterations)
            raise AppError(
                code="INVALID_CREDENTIALS",
                message="Invalid email or password.",
                status_code=401,
            )

        password_valid = verify_password_equalized(
            password,
            user.password_hash,
            target_iterations=target_iterations,
        )
        if not password_valid or not user.is_active:
            raise AppError(
                code="INVALID_CREDENTIALS",
                message="Invalid email or password.",
                status_code=401,
            )

        if needs_password_rehash(user.password_hash, target_iterations=target_iterations):
            upgraded_hash = hash_password(password, iterations=target_iterations)
            self._users.update_password_hash(user, upgraded_hash)

        now = utc_now()
        self._sessions.delete_expired(now)

        raw_token = generate_session_token()
        token_hash = hash_session_token(raw_token)
        expires_at = now + timedelta(hours=self._settings.session_ttl_hours)

        self._sessions.create(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=expires_at,
        )
        return user, raw_token, expires_at

    def authenticate_session(self, raw_token: str | None) -> User:
        if not raw_token:
            raise AppError(
                code="UNAUTHORIZED",
                message="Authentication required.",
                status_code=401,
            )

        token_hash = hash_session_token(raw_token)
        user_session = self._sessions.get_by_token_hash(token_hash)
        if user_session is None:
            raise AppError(
                code="UNAUTHORIZED",
                message="Invalid or expired session.",
                status_code=401,
            )

        if ensure_utc(user_session.expires_at) <= utc_now():
            self._sessions.delete_by_id(user_session.id)
            raise AppError(
                code="SESSION_EXPIRED",
                message="Session has expired. Please sign in again.",
                status_code=401,
            )

        if not user_session.user.is_active:
            self._sessions.delete_by_id(user_session.id)
            raise AppError(
                code="UNAUTHORIZED",
                message="Account is inactive.",
                status_code=401,
            )

        return user_session.user

    def logout(self, raw_token: str | None) -> None:
        if not raw_token:
            return
        token_hash = hash_session_token(raw_token)
        session_id = self._sessions.get_id_by_token_hash(token_hash)
        if session_id is None:
            return
        self._sessions.delete_by_id(session_id)
        self._sessions.delete_expired(utc_now())
