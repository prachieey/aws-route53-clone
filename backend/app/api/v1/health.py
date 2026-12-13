from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.config import Settings
from app.db.database import check_database_connection
from app.schemas.common import HealthResponse

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=HealthResponse, summary="Service and database health check")
def health_check(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> HealthResponse:
    settings: Settings = request.app.state.settings
    db_ok = check_database_connection(db)
    if not db_ok:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return HealthResponse(
        status="ok" if db_ok else "degraded",
        service=settings.app_name,
        environment=settings.app_env,
        database="connected" if db_ok else "unavailable",
    )
