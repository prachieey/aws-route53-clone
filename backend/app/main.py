from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_router
from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.db import models as _models  # noqa: F401
from app.db.database import Base, create_db_engine, create_session_factory
from app.db.migrations import migrate_sqlite_schema
from app.db.models import utc_now
from app.db.postgres_schema import (
    ensure_postgres_cname_trigger,
    ensure_postgres_validation_functions,
)
from app.db.seed import seed_demo_user
from app.repositories.session_repository import SessionRepository
from app.schemas.common import ErrorResponse


def _sanitize_validation_errors(errors: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Keep validation details useful without returning submitted input or context."""
    safe_fields = ("loc", "msg", "type")
    return [{field: error[field] for field in safe_fields if field in error} for error in errors]


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the FastAPI application instance."""
    resolved_settings = settings or get_settings()
    cors_origins = resolved_settings.cors_origin_list
    if not cors_origins or any("*" in origin for origin in cors_origins):
        raise ValueError(
            "Wildcard or empty CORS_ORIGINS is not permitted when credentialed CORS is enabled."
        )

    engine = create_db_engine(resolved_settings.database_url)
    session_factory = create_session_factory(engine)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        try:
            ensure_postgres_validation_functions(engine)
            Base.metadata.create_all(bind=engine)
            migrate_sqlite_schema(engine)
            ensure_postgres_cname_trigger(engine)
            with session_factory() as db:
                seed_demo_user(db, resolved_settings)
                SessionRepository(db).delete_expired(utc_now())
            yield
        finally:
            engine.dispose()

    app = FastAPI(
        title=resolved_settings.app_name,
        version="0.1.0",
        lifespan=lifespan,
    )
    app.state.settings = resolved_settings
    app.state.engine = engine
    app.state.session_factory = session_factory

    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization", "X-Session-Slot"],
    )

    @app.exception_handler(AppError)
    async def app_error_handler(_request: Request, exc: AppError) -> JSONResponse:
        payload = ErrorResponse(code=exc.code, message=exc.message, details=exc.details)
        return JSONResponse(status_code=exc.status_code, content=payload.model_dump())

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        payload = ErrorResponse(
            code="VALIDATION_ERROR",
            message="Request validation failed.",
            details=_sanitize_validation_errors(exc.errors()),
        )
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content=payload.model_dump(),
        )

    @app.exception_handler(Exception)
    async def unexpected_error_handler(_request: Request, _exc: Exception) -> JSONResponse:
        payload = ErrorResponse(
            code="INTERNAL_SERVER_ERROR",
            message="An unexpected error occurred.",
        )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content=payload.model_dump(),
        )

    app.include_router(api_router, prefix=resolved_settings.api_v1_prefix)
    return app


app = create_app()
