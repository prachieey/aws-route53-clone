from __future__ import annotations

from datetime import datetime

from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.db.models import UserSession


class SessionRepository:
    """Data-access layer for server-side UserSession records."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def create(
        self,
        *,
        user_id: str,
        token_hash: str,
        expires_at: datetime,
        commit: bool = True,
    ) -> UserSession:
        user_session = UserSession(
            user_id=user_id,
            token_hash=token_hash,
            expires_at=expires_at,
        )
        self._db.add(user_session)
        try:
            if commit:
                self._db.commit()
                self._db.refresh(user_session)
            else:
                self._db.flush()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        return user_session

    def get_by_token_hash(self, token_hash: str) -> UserSession | None:
        stmt = (
            select(UserSession)
            .options(joinedload(UserSession.user))
            .where(UserSession.token_hash == token_hash)
        )
        return self._db.scalar(stmt)

    def get_id_by_token_hash(self, token_hash: str) -> str | None:
        stmt = select(UserSession.id).where(UserSession.token_hash == token_hash)
        return self._db.scalar(stmt)

    def delete_by_id(self, session_id: str) -> None:
        try:
            self._db.execute(delete(UserSession).where(UserSession.id == session_id))
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise

    def delete_by_token_hash(self, token_hash: str) -> int:
        try:
            result = self._db.execute(
                delete(UserSession).where(UserSession.token_hash == token_hash)
            )
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        return int(result.rowcount or 0)

    def delete_expired(self, now: datetime, *, commit: bool = True) -> int:
        try:
            result = self._db.execute(delete(UserSession).where(UserSession.expires_at <= now))
            if commit:
                self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        return int(result.rowcount or 0)
