from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictStr

from app.core.dns_validation import DnsRecordType
from app.schemas.dns_record import DnsRecordResponse
from app.schemas.hosted_zone import HostedZoneResponse

BindPreviewStatus = Literal["ready", "conflict", "invalid"]
ExportFormat = Literal["json", "bind"]


class DnsRecordBulkDeleteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    record_ids: list[StrictStr] = Field(min_length=1, max_length=100)


class DnsRecordBulkDeleteResponse(BaseModel):
    deleted_ids: list[str]
    not_found_ids: list[str]
    deleted_count: int


class BindImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: StrictStr = Field(min_length=1, max_length=524_288)
    dry_run: StrictBool = True
    skip_conflicts: StrictBool = True


class BindImportPreviewItem(BaseModel):
    name: str
    record_type: DnsRecordType
    ttl: int
    values: list[str]
    line_numbers: list[int]
    status: BindPreviewStatus
    reason: Optional[str] = None  # noqa: UP007


class BindImportErrorItem(BaseModel):
    line: int
    raw_line: str
    message: str


class BindImportResponse(BaseModel):
    dry_run: bool
    zone_id: str
    zone_name: str
    total_parsed: int
    ready_count: int
    conflict_count: int
    invalid_count: int
    imported_count: int
    records: list[BindImportPreviewItem]
    imported_records: list[DnsRecordResponse]
    errors: list[BindImportErrorItem]
    warnings: list[str]


class HostedZoneExportJsonResponse(BaseModel):
    exported_at: datetime
    hosted_zone: HostedZoneResponse
    records: list[DnsRecordResponse]
