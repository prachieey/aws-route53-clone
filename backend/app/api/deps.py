from __future__ import annotations

from collections.abc import Generator

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.models import User
from app.services.auth_service import AuthService


def get_settings_dep(request: Request) -> Settings:
    """Return the application Settings bound to the FastAPI app state."""
    return request.app.state.settings


def get_db(request: Request) -> Generator[Session, None, None]:
    """Provide a scoped SQLAlchemy session per HTTP request."""
    session_factory = request.app.state.session_factory
    db: Session = session_factory()
    try:
        yield db
    finally:
        db.close()


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> User:
    """Resolve and validate the authenticated user from the HttpOnly session cookie."""
    raw_token = request.cookies.get(settings.session_cookie_name)
    auth_service = AuthService(db, settings)
    return auth_service.authenticate_session(raw_token)
