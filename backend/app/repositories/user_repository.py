from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.db.models import User


class UserRepository:
    """Data-access layer for User records."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def get_by_id(self, user_id: str) -> User | None:
        return self._db.get(User, user_id)

    def get_by_email(self, email: str) -> User | None:
        normalized = email.strip().lower()
        return self._db.scalar(select(User).where(User.email == normalized))

    def create(
        self,
        *,
        email: str,
        full_name: str,
        password_hash: str,
        commit: bool = True,
    ) -> User:
        user = User(
            email=email.strip().lower(),
            full_name=full_name.strip(),
            password_hash=password_hash,
            is_active=True,
        )
        self._db.add(user)
        try:
            if commit:
                self._db.commit()
                self._db.refresh(user)
            else:
                self._db.flush()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        return user

    def update_password_hash(self, user: User, password_hash: str) -> User:
        user.password_hash = password_hash
        self._db.add(user)
        try:
            self._db.commit()
            self._db.refresh(user)
        except SQLAlchemyError:
            self._db.rollback()
            raise
        return user
