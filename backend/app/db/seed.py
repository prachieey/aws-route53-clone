from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import hash_password
from app.db.models import User


def seed_demo_user(db: Session, settings: Settings) -> User | None:
    """Idempotently and concurrency-safely seed the configured demo account.

    Handles concurrent startup races by catching ``IntegrityError`` on the unique
    email constraint, rolling back, and returning the existing user without
    modifying their password hash.
    """
    if not settings.seed_demo_account:
        return None

    email = settings.demo_user_email.strip().lower()
    password = settings.demo_user_password
    full_name = settings.demo_user_name.strip() or "Route 53 Admin"

    if not email or not password:
        return None

    existing = db.scalar(select(User).where(User.email == email))
    if existing is not None:
        return existing

    user = User(
        email=email,
        full_name=full_name,
        password_hash=hash_password(password, iterations=settings.pbkdf2_iterations),
        is_active=True,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return db.scalar(select(User).where(User.email == email))

    db.refresh(user)
    return user
