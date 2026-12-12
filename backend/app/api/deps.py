from __future__ import annotations

import re
from collections.abc import Generator

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.models import User
from app.services.auth_service import AuthService

SESSION_SLOT_HEADER = "x-session-slot"
_SESSION_SLOT_PATTERN = re.compile(r"^[a-zA-Z0-9_-]{4,24}$")


def resolve_session_cookie_name(request: Request, settings: Settings) -> str:
    """Resolve the HttpOnly session cookie name, optionally scoped to a validated tab slot."""
    raw_slot = (request.headers.get(SESSION_SLOT_HEADER) or "").strip()
    if raw_slot and _SESSION_SLOT_PATTERN.fullmatch(raw_slot):
        return f"{settings.session_cookie_name}_{raw_slot}"
    return settings.session_cookie_name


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
    cookie_name = resolve_session_cookie_name(request, settings)
    raw_token = request.cookies.get(cookie_name)
    auth_service = AuthService(db, settings)
    return auth_service.authenticate_session(raw_token)
