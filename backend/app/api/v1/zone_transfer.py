from __future__ import annotations

import re
from typing import Optional

from fastapi import APIRouter, Depends, Query, Response
from fastapi.responses import JSONResponse, PlainTextResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.db.models import User
from app.schemas.zone_transfer import (
    BindImportRequest,
    BindImportResponse,
    DnsRecordBulkDeleteRequest,
    DnsRecordBulkDeleteResponse,
    ExportFormat,
)
from app.services.zone_transfer_service import ZoneTransferService

router = APIRouter(
    prefix="/hosted-zones/{zone_id}",
    tags=["Zone Import / Export & Bulk Operations"],
)

_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


def _safe_filename(zone_name: str, extension: str) -> str:
    cleaned = _SAFE_FILENAME_RE.sub("_", zone_name).strip("._") or "hosted-zone"
    return f"{cleaned}.{extension}"


@router.post(
    "/records/bulk-delete",
    response_model=DnsRecordBulkDeleteResponse,
    summary="Bulk delete multiple DNS records in an owned hosted zone",
)
def bulk_delete_dns_records(
    zone_id: str,
    payload: DnsRecordBulkDeleteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DnsRecordBulkDeleteResponse:
    service = ZoneTransferService(db)
    return service.bulk_delete_records(
        owner_id=current_user.id,
        zone_id=zone_id,
        record_ids=payload.record_ids,
    )


@router.post(
    "/records/import-bind",
    response_model=BindImportResponse,
    summary="Preview or import DNS records from a BIND zone file",
)
def import_bind_zone_records(
    zone_id: str,
    payload: BindImportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BindImportResponse:
    service = ZoneTransferService(db)
    return service.import_bind_zone(
        owner_id=current_user.id,
        zone_id=zone_id,
        payload=payload,
    )


@router.get(
    "/export",
    summary="Export an owned hosted zone and its DNS records as JSON or BIND zone file",
)
def export_hosted_zone(
    zone_id: str,
    export_format: ExportFormat = Query(default="json", alias="format"),
    record_ids: Optional[str] = Query(default=None, max_length=4096),  # noqa: UP007
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    parsed_record_ids: list[str] | None = None
    if record_ids is not None and record_ids.strip():
        parsed_record_ids = [rid.strip() for rid in record_ids.split(",") if rid.strip()]

    service = ZoneTransferService(db)

    if export_format == "bind":
        zone_name, bind_text = service.export_zone_bind(
            owner_id=current_user.id,
            zone_id=zone_id,
            record_ids=parsed_record_ids,
        )
        filename = _safe_filename(zone_name, "zone")
        return PlainTextResponse(
            content=bind_text,
            media_type="text/plain; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    export_payload = service.export_zone_json(
        owner_id=current_user.id,
        zone_id=zone_id,
        record_ids=parsed_record_ids,
    )
    filename = _safe_filename(export_payload.hosted_zone.name, "json")
    return JSONResponse(
        content=export_payload.model_dump(mode="json"),
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
