from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db, get_settings_dep
from app.core.config import Settings
from app.db.models import User
from app.schemas.auth import AuthResponse, LoginRequest, LogoutResponse, UserResponse
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/login", response_model=AuthResponse, summary="Sign in and issue session cookie")
def login(
    payload: LoginRequest,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> AuthResponse:
    auth_service = AuthService(db, settings)
    user, raw_token, expires_at = auth_service.login(
        email=payload.email,
        password=payload.password,
    )

    response.set_cookie(
        key=settings.session_cookie_name,
        value=raw_token,
        max_age=settings.session_ttl_hours * 3600,
        httponly=True,
        secure=settings.effective_cookie_secure,
        samesite="lax",
        path="/",
    )

    return AuthResponse(
        user=UserResponse.model_validate(user),
        expires_at=expires_at,
    )


@router.post("/logout", response_model=LogoutResponse, summary="Revoke session and clear cookie")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> LogoutResponse:
    raw_token = request.cookies.get(settings.session_cookie_name)
    auth_service = AuthService(db, settings)
    auth_service.logout(raw_token)

    response.delete_cookie(
        key=settings.session_cookie_name,
        httponly=True,
        secure=settings.effective_cookie_secure,
        samesite="lax",
        path="/",
    )

    return LogoutResponse(message="Signed out successfully.")


@router.get("/me", response_model=UserResponse, summary="Get currently authenticated user")
def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    return UserResponse.model_validate(current_user)
