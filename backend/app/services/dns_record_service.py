from __future__ import annotations

import json
import math

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.dns_validation import (
    DnsRecordType,
    RoutingPolicy,
    resolve_record_name_for_zone,
    validate_record_values,
    validate_ttl,
)
from app.core.domain import validate_values_json_payload
from app.core.exceptions import AppError
from app.db.models import DnsRecord, HostedZone
from app.repositories.dns_record_repository import DnsRecordRepository
from app.schemas.common import PaginatedResponse
from app.schemas.dns_record import (
    DnsRecordCreateRequest,
    DnsRecordResponse,
    DnsRecordSortBy,
    DnsRecordUpdateRequest,
    SortOrder,
)


def _deserialize_values(values_json: str) -> list[str]:
    try:
        validate_values_json_payload(values_json)
        parsed = json.loads(values_json)
    except ValueError as exc:
        raise AppError(
            code="CORRUPTED_RECORD_DATA",
            message="Stored DNS record values are corrupted and cannot be read.",
            status_code=500,
        ) from exc
    return [str(item) for item in parsed]


def _to_response(record: DnsRecord) -> DnsRecordResponse:
    return DnsRecordResponse(
        id=record.id,
        hosted_zone_id=record.hosted_zone_id,
        name=record.name,
        record_type=record.record_type,  # type: ignore[arg-type]
        ttl=record.ttl,
        values=_deserialize_values(record.values_json),
        routing_policy=record.routing_policy,  # type: ignore[arg-type]
        comment=record.comment,
        created_at=record.created_at,
        updated_at=record.updated_at,
    )


class DnsRecordService:
    """Business logic for owner-scoped DNS Record CRUD, validation, and conflict rules."""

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

    def _require_record_in_zone(self, *, zone_id: str, record_id: str) -> DnsRecord:
        record = self._repo.get_by_id_in_zone(record_id, zone_id)
        if record is None:
            raise AppError(
                code="DNS_RECORD_NOT_FOUND",
                message="DNS record not found.",
                status_code=404,
            )
        return record

    def _validate_complete_record(
        self,
        *,
        zone: HostedZone,
        raw_name: str,
        record_type: DnsRecordType,
        ttl: int,
        raw_values: list[str],
    ) -> tuple[str, int, list[str]]:
        try:
            normalized_name = resolve_record_name_for_zone(raw_name, zone.normalized_name)
            validated_ttl = validate_ttl(ttl)
            canonical_values = validate_record_values(record_type, raw_values)
        except ValueError as exc:
            raise AppError(
                code="VALIDATION_ERROR",
                message=str(exc),
                status_code=422,
            ) from exc

        if record_type == "CNAME" and normalized_name == zone.normalized_name:
            raise AppError(
                code="CNAME_APEX_NOT_ALLOWED",
                message="CNAME records are not allowed at the hosted zone apex.",
                status_code=422,
            )

        return normalized_name, validated_ttl, canonical_values

    def _check_conflicts(
        self,
        *,
        hosted_zone_id: str,
        normalized_name: str,
        record_type: DnsRecordType,
        exclude_record_id: str | None = None,
    ) -> None:
        existing_at_name = self._repo.list_by_name_in_zone(
            hosted_zone_id,
            normalized_name,
            exclude_record_id=exclude_record_id,
        )
        for existing in existing_at_name:
            if existing.record_type == record_type:
                raise AppError(
                    code="DNS_RECORD_ALREADY_EXISTS",
                    message=(
                        f"A {record_type} record set for '{normalized_name}' "
                        "already exists in this hosted zone."
                    ),
                    status_code=409,
                )
            if record_type == "CNAME" or existing.record_type == "CNAME":
                raise AppError(
                    code="DNS_RECORD_CNAME_CONFLICT",
                    message=(
                        f"CNAME records cannot coexist with other record types "
                        f"at '{normalized_name}'."
                    ),
                    status_code=409,
                )

    @staticmethod
    def _translate_integrity_error(
        exc: IntegrityError,
        *,
        normalized_name: str,
        record_type: DnsRecordType,
    ) -> AppError:
        orig_text = str(exc.orig) if exc.orig is not None else str(exc)
        if "CNAME_AT_ZONE_APEX" in orig_text:
            return AppError(
                code="CNAME_APEX_NOT_ALLOWED",
                message="CNAME records are not allowed at the hosted zone apex.",
                status_code=422,
            )
        if "CNAME_CONFLICT" in orig_text:
            return AppError(
                code="DNS_RECORD_CNAME_CONFLICT",
                message=(
                    f"CNAME records cannot coexist with other record types at '{normalized_name}'."
                ),
                status_code=409,
            )
        return AppError(
            code="DNS_RECORD_ALREADY_EXISTS",
            message=(
                f"A {record_type} record set for '{normalized_name}' "
                "already exists in this hosted zone."
            ),
            status_code=409,
        )

    def list_records(
        self,
        *,
        owner_id: str,
        zone_id: str,
        search: str | None = None,
        record_type: DnsRecordType | None = None,
        sort_by: DnsRecordSortBy = "name",
        sort_order: SortOrder = "asc",
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedResponse[DnsRecordResponse]:
        zone = self._require_owned_zone(owner_id=owner_id, zone_id=zone_id)
        records, total = self._repo.list_for_zone(
            zone.id,
            zone_normalized_name=zone.normalized_name,
            search=search,
            record_type=record_type,
            sort_by=sort_by,
            sort_order=sort_order,
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return PaginatedResponse[DnsRecordResponse](
            items=[_to_response(record) for record in records],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def create_record(
        self,
        *,
        owner_id: str,
        zone_id: str,
        payload: DnsRecordCreateRequest,
    ) -> DnsRecordResponse:
        zone = self._require_owned_zone(owner_id=owner_id, zone_id=zone_id)
        normalized_name, validated_ttl, canonical_values = self._validate_complete_record(
            zone=zone,
            raw_name=payload.name,
            record_type=payload.record_type,
            ttl=payload.ttl,
            raw_values=payload.values,
        )
        self._check_conflicts(
            hosted_zone_id=zone.id,
            normalized_name=normalized_name,
            record_type=payload.record_type,
        )

        try:
            record = self._repo.create(
                hosted_zone_id=zone.id,
                name=normalized_name,
                record_type=payload.record_type,
                ttl=validated_ttl,
                values=canonical_values,
                routing_policy=payload.routing_policy,
                comment=payload.comment,
            )
        except IntegrityError as exc:
            raise self._translate_integrity_error(
                exc,
                normalized_name=normalized_name,
                record_type=payload.record_type,
            ) from exc

        return _to_response(record)

    def get_record(
        self,
        *,
        owner_id: str,
        zone_id: str,
        record_id: str,
    ) -> DnsRecordResponse:
        zone = self._require_owned_zone(owner_id=owner_id, zone_id=zone_id)
        record = self._require_record_in_zone(zone_id=zone.id, record_id=record_id)
        return _to_response(record)

    def update_record(
        self,
        *,
        owner_id: str,
        zone_id: str,
        record_id: str,
        payload: DnsRecordUpdateRequest,
    ) -> DnsRecordResponse:
        zone = self._require_owned_zone(owner_id=owner_id, zone_id=zone_id)
        record = self._require_record_in_zone(zone_id=zone.id, record_id=record_id)

        candidate_name = payload.name if payload.name is not None else record.name
        candidate_type: DnsRecordType = (
            payload.record_type if payload.record_type is not None else record.record_type  # type: ignore[assignment]
        )
        candidate_ttl = payload.ttl if payload.ttl is not None else record.ttl
        candidate_values = (
            payload.values
            if payload.values is not None
            else _deserialize_values(record.values_json)
        )
        candidate_routing: RoutingPolicy = (
            payload.routing_policy if payload.routing_policy is not None else record.routing_policy  # type: ignore[assignment]
        )
        candidate_comment = payload.comment if payload.comment is not None else record.comment

        normalized_name, validated_ttl, canonical_values = self._validate_complete_record(
            zone=zone,
            raw_name=candidate_name,
            record_type=candidate_type,
            ttl=candidate_ttl,
            raw_values=candidate_values,
        )
        self._check_conflicts(
            hosted_zone_id=zone.id,
            normalized_name=normalized_name,
            record_type=candidate_type,
            exclude_record_id=record.id,
        )

        try:
            updated = self._repo.update(
                record,
                name=normalized_name,
                record_type=candidate_type,
                ttl=validated_ttl,
                values=canonical_values,
                routing_policy=candidate_routing,
                comment=candidate_comment,
            )
        except IntegrityError as exc:
            raise self._translate_integrity_error(
                exc,
                normalized_name=normalized_name,
                record_type=candidate_type,
            ) from exc

        return _to_response(updated)

    def delete_record(
        self,
        *,
        owner_id: str,
        zone_id: str,
        record_id: str,
    ) -> None:
        zone = self._require_owned_zone(owner_id=owner_id, zone_id=zone_id)
        record = self._require_record_in_zone(zone_id=zone.id, record_id=record_id)
        self._repo.delete(record)
