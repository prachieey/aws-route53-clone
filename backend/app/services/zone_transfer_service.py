from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.bind_zone import parse_bind_zone_file, render_bind_zone_file
from app.core.dns_validation import DnsRecordType, RoutingPolicy
from app.core.exceptions import AppError
from app.db.models import HostedZone
from app.repositories.dns_record_repository import DnsRecordRepository
from app.schemas.dns_record import DnsRecordResponse
from app.schemas.hosted_zone import HostedZoneResponse
from app.schemas.zone_transfer import (
    BindImportErrorItem,
    BindImportPreviewItem,
    BindImportRequest,
    BindImportResponse,
    DnsRecordBulkDeleteResponse,
    HostedZoneExportJsonResponse,
)
from app.services.dns_record_service import _deserialize_values, _to_response


class ZoneTransferService:
    """Owner-scoped bulk DNS operations, BIND zone import, and Hosted Zone export."""

    def __init__(self, db: Session) -> None:
        self._repo = DnsRecordRepository(db)

    def _require_owned_zone(self, *, owner_id: str, zone_id: str) -> HostedZone:
        zone = self._repo.get_owned_zone(zone_id, owner_id)
        if zone is None:
            raise AppError(
                code="HOSTED_ZONE_NOT_FOUND",
                message="Hosted zone not found.",
                status_code=404,
            )
        return zone

    def bulk_delete_records(
        self,
        *,
        owner_id: str,
        zone_id: str,
        record_ids: list[str],
    ) -> DnsRecordBulkDeleteResponse:
        zone = self._require_owned_zone(owner_id=owner_id, zone_id=zone_id)
        cleaned_ids = [rid.strip() for rid in record_ids if rid.strip()]
        if not cleaned_ids:
            raise AppError(
                code="VALIDATION_ERROR",
                message="At least one valid DNS record ID must be provided.",
                status_code=422,
            )
        deleted_ids, not_found_ids = self._repo.delete_many_in_zone(zone.id, cleaned_ids)
        return DnsRecordBulkDeleteResponse(
            deleted_ids=deleted_ids,
            not_found_ids=not_found_ids,
            deleted_count=len(deleted_ids),
        )

    def import_bind_zone(
        self,
        *,
        owner_id: str,
        zone_id: str,
        payload: BindImportRequest,
    ) -> BindImportResponse:
        zone = self._require_owned_zone(owner_id=owner_id, zone_id=zone_id)
        parsed = parse_bind_zone_file(payload.content, zone.normalized_name)

        existing_records = self._repo.list_all_for_zone(zone.id)
        existing_types_by_name: dict[str, set[str]] = {}
        for rec in existing_records:
            existing_types_by_name.setdefault(rec.normalized_name, set()).add(rec.record_type)

        preview_items: list[BindImportPreviewItem] = []
        ready_to_create: list[tuple[str, DnsRecordType, int, list[str], RoutingPolicy, str]] = []
        ready_count = 0
        conflict_count = 0
        invalid_count = 0

        for item in parsed.records:
            if item.status == "invalid":
                invalid_count += 1
                preview_items.append(
                    BindImportPreviewItem(
                        name=item.name,
                        record_type=item.record_type,
                        ttl=item.ttl,
                        values=item.values,
                        line_numbers=item.line_numbers,
                        status="invalid",
                        reason=item.error or "Invalid record.",
                    )
                )
                continue

            existing_at_name = existing_types_by_name.get(item.name, set())
            if item.record_type in existing_at_name:
                conflict_count += 1
                preview_items.append(
                    BindImportPreviewItem(
                        name=item.name,
                        record_type=item.record_type,
                        ttl=item.ttl,
                        values=item.values,
                        line_numbers=item.line_numbers,
                        status="conflict",
                        reason=(
                            f"A {item.record_type} record set for '{item.name}' "
                            "already exists in this hosted zone."
                        ),
                    )
                )
                continue

            if existing_at_name and (item.record_type == "CNAME" or "CNAME" in existing_at_name):
                conflict_count += 1
                preview_items.append(
                    BindImportPreviewItem(
                        name=item.name,
                        record_type=item.record_type,
                        ttl=item.ttl,
                        values=item.values,
                        line_numbers=item.line_numbers,
                        status="conflict",
                        reason=(
                            "CNAME records cannot coexist with other record types "
                            f"at '{item.name}'."
                        ),
                    )
                )
                continue

            ready_count += 1
            preview_items.append(
                BindImportPreviewItem(
                    name=item.name,
                    record_type=item.record_type,
                    ttl=item.ttl,
                    values=item.values,
                    line_numbers=item.line_numbers,
                    status="ready",
                    reason=None,
                )
            )
            ready_to_create.append(
                (item.name, item.record_type, item.ttl, item.values, "simple", "")
            )

        error_items = [
            BindImportErrorItem(
                line=err.line,
                raw_line=err.raw_line,
                message=err.message,
            )
            for err in parsed.errors
        ]

        imported_responses: list[DnsRecordResponse] = []
        if not payload.dry_run:
            parse_error_count = len(error_items)
            if not payload.skip_conflicts and (
                conflict_count > 0 or invalid_count > 0 or parse_error_count > 0
            ):
                raise AppError(
                    code="BIND_IMPORT_CONFLICT",
                    message=(
                        f"Import aborted: {conflict_count} conflicting record(s), "
                        f"{invalid_count} invalid record set(s), and "
                        f"{parse_error_count} parse error(s) detected."
                    ),
                    status_code=409,
                    details={
                        "conflict_count": conflict_count,
                        "invalid_count": invalid_count,
                        "error_count": parse_error_count,
                    },
                )

            if ready_to_create:
                try:
                    created = self._repo.create_many(
                        hosted_zone_id=zone.id,
                        items=ready_to_create,
                    )
                except IntegrityError as exc:
                    raise AppError(
                        code="BIND_IMPORT_CONFLICT",
                        message=(
                            "Import failed due to a concurrent record conflict. "
                            "Please re-preview the BIND zone file and try again."
                        ),
                        status_code=409,
                    ) from exc
                imported_responses = [_to_response(rec) for rec in created]

        return BindImportResponse(
            dry_run=payload.dry_run,
            zone_id=zone.id,
            zone_name=zone.name,
            total_parsed=len(preview_items),
            ready_count=ready_count,
            conflict_count=conflict_count,
            invalid_count=invalid_count,
            imported_count=len(imported_responses),
            records=preview_items,
            imported_records=imported_responses,
            errors=error_items,
            warnings=parsed.warnings,
        )

    def export_zone_json(
        self,
        *,
        owner_id: str,
        zone_id: str,
        record_ids: list[str] | None = None,
    ) -> HostedZoneExportJsonResponse:
        zone = self._require_owned_zone(owner_id=owner_id, zone_id=zone_id)
        all_records = self._repo.list_all_for_zone(zone.id)
        if record_ids is not None:
            id_set = set(record_ids)
            selected_records = [rec for rec in all_records if rec.id in id_set]
        else:
            selected_records = all_records

        zone_dto = HostedZoneResponse(
            id=zone.id,
            owner_id=zone.owner_id,
            name=zone.name,
            comment=zone.comment,
            zone_type=zone.zone_type,  # type: ignore[arg-type]
            record_count=len(all_records),
            created_at=zone.created_at,
            updated_at=zone.updated_at,
        )
        return HostedZoneExportJsonResponse(
            exported_at=datetime.now(timezone.utc),
            hosted_zone=zone_dto,
            records=[_to_response(rec) for rec in selected_records],
        )

    def export_zone_bind(
        self,
        *,
        owner_id: str,
        zone_id: str,
        record_ids: list[str] | None = None,
    ) -> tuple[str, str]:
        """Return ``(zone_name, bind_content)`` for an owned hosted zone."""
        zone = self._require_owned_zone(owner_id=owner_id, zone_id=zone_id)
        records = self._repo.list_all_for_zone(zone.id, record_ids=record_ids)
        formatted_rows: list[tuple[str, DnsRecordType, int, list[str], str]] = [
            (
                rec.name,
                rec.record_type,  # type: ignore[arg-type]
                rec.ttl,
                _deserialize_values(rec.values_json),
                rec.comment,
            )
            for rec in records
        ]
        content = render_bind_zone_file(
            zone_id=zone.id,
            zone_name=zone.name,
            zone_type=zone.zone_type,
            records=formatted_rows,
        )
        return zone.name, content
