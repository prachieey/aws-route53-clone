from __future__ import annotations

import json
import secrets
import string
from datetime import datetime, timezone
from typing import Any, Optional
from uuid import uuid4

from sqlalchemy import (
    DDL,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    TypeDecorator,
    UniqueConstraint,
    event,
)
from sqlalchemy.orm import Mapped, ORMExecuteState, Session, mapped_column, relationship, validates

from app.core.domain import (
    generate_hosted_zone_nameservers,
    normalize_domain_name,
    normalize_hosted_zone_name,
    validate_values_json_payload,
)
from app.db.database import Base

ZONE_ID_ALPHABET = string.ascii_uppercase + string.digits
SUPPORTED_RECORD_TYPES = ("A", "AAAA", "CNAME", "TXT", "MX", "NS", "PTR", "SRV", "CAA")


def utc_now() -> datetime:
    """Return the current timezone-aware UTC timestamp."""
    return datetime.now(timezone.utc)


def ensure_utc(dt: datetime) -> datetime:
    """Normalize naive datetimes loaded from SQLite as timezone-aware UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class UTCDateTime(TypeDecorator[datetime]):
    """SQLAlchemy DateTime type that guarantees timezone-aware UTC values with SQLite."""

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect: Any) -> datetime | None:
        if value is None:
            return None
        return ensure_utc(value)

    def process_result_value(self, value: datetime | None, dialect: Any) -> datetime | None:
        if value is None:
            return None
        return ensure_utc(value)


def generate_uuid() -> str:
    return str(uuid4())


def generate_hosted_zone_id() -> str:
    """Generate a Route 53-style Hosted Zone identifier (e.g., Z0123456789ABCDEF)."""
    suffix = "".join(secrets.choice(ZONE_ID_ALPHABET) for _ in range(16))
    return f"Z{suffix}"


def _default_hosted_zone_nameservers(context: Any) -> str:
    """Compute deterministic Route 53-style nameservers JSON from the zone's ID."""
    zone_id = str(context.get_current_parameters()["id"])
    return json.dumps(generate_hosted_zone_nameservers(zone_id))


def generate_prefixed_id(prefix: str, length: int = 12) -> str:
    """Generate a Route 53-style prefixed identifier."""
    suffix = "".join(secrets.choice(ZONE_ID_ALPHABET) for _ in range(length))
    return f"{prefix}{suffix}"


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        UTCDateTime, nullable=False, default=utc_now, onupdate=utc_now
    )

    sessions: Mapped[list[UserSession]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    hosted_zones: Mapped[list[HostedZone]] = relationship(
        back_populates="owner",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class UserSession(Base):
    __tablename__ = "sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utc_now)

    user: Mapped[User] = relationship(back_populates="sessions")


class HostedZone(Base):
    __tablename__ = "hosted_zones"
    __table_args__ = (
        UniqueConstraint(
            "owner_id",
            "normalized_name",
            name="uq_hosted_zones_owner_normalized_name",
        ),
        CheckConstraint("zone_type IN ('public', 'private')", name="ck_hosted_zones_type"),
        CheckConstraint(
            "name = normalized_name AND is_valid_hosted_zone_fqdn(normalized_name) = 1",
            name="ck_hosted_zones_name_normalized",
        ),
        Index("ix_hosted_zones_owner_name", "owner_id", "normalized_name"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=generate_hosted_zone_id)
    owner_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    normalized_name: Mapped[str] = mapped_column(String(255), nullable=False)
    zone_type: Mapped[str] = mapped_column(String(16), nullable=False, default="public")
    comment: Mapped[str] = mapped_column(Text, nullable=False, default="")
    nameservers_json: Mapped[str] = mapped_column(
        Text, nullable=False, default=_default_hosted_zone_nameservers
    )
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        UTCDateTime, nullable=False, default=utc_now, onupdate=utc_now
    )

    owner: Mapped[User] = relationship(back_populates="hosted_zones")
    records: Mapped[list[DnsRecord]] = relationship(
        back_populates="hosted_zone",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    @validates("name")
    def _validate_name(self, _key: str, value: str) -> str:
        normalized = normalize_hosted_zone_name(value)
        self.normalized_name = normalized
        return normalized


class DnsRecord(Base):
    __tablename__ = "dns_records"
    __table_args__ = (
        UniqueConstraint(
            "hosted_zone_id",
            "normalized_name",
            "record_type",
            name="uq_dns_records_zone_name_type",
        ),
        CheckConstraint(
            "record_type IN ('A', 'AAAA', 'CNAME', 'TXT', 'MX', 'NS', 'PTR', 'SRV', 'CAA')",
            name="ck_dns_records_type",
        ),
        CheckConstraint("ttl >= 0 AND ttl <= 2147483647", name="ck_dns_records_ttl_range"),
        CheckConstraint(
            "name = normalized_name AND is_valid_dns_record_fqdn(normalized_name) = 1",
            name="ck_dns_records_name_normalized",
        ),
        CheckConstraint(
            "is_valid_dns_values_json(values_json) = 1",
            name="ck_dns_records_values_json",
        ),
        Index("ix_dns_records_zone_type", "hosted_zone_id", "record_type"),
        Index("ix_dns_records_zone_name", "hosted_zone_id", "normalized_name"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    hosted_zone_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("hosted_zones.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    normalized_name: Mapped[str] = mapped_column(String(255), nullable=False)
    record_type: Mapped[str] = mapped_column(String(10), nullable=False)
    ttl: Mapped[int] = mapped_column(Integer, nullable=False, default=300)
    values_json: Mapped[str] = mapped_column(Text, nullable=False)
    routing_policy: Mapped[str] = mapped_column(String(32), nullable=False, default="simple")
    comment: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        UTCDateTime, nullable=False, default=utc_now, onupdate=utc_now
    )

    hosted_zone: Mapped[HostedZone] = relationship(back_populates="records")

    @validates("name")
    def _validate_name(self, _key: str, value: str) -> str:
        normalized = normalize_domain_name(value, allow_wildcard=True, allow_underscores=True)
        self.normalized_name = normalized
        return normalized

    @validates("values_json")
    def _validate_values_json(self, _key: str, value: str) -> str:
        return validate_values_json_payload(value)


class TrafficPolicy(Base):
    __tablename__ = "traffic_policies"
    __table_args__ = (
        UniqueConstraint("owner_id", "name", name="uq_traffic_policies_owner_name"),
        CheckConstraint(
            "routing_type IN ('weighted', 'latency', 'failover', 'geolocation', 'geoproximity')",
            name="ck_traffic_policies_routing_type",
        ),
        CheckConstraint("version >= 1", name="ck_traffic_policies_version"),
        Index("ix_traffic_policies_owner_name", "owner_id", "name"),
    )

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: generate_prefixed_id("TP", 12),
    )
    owner_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    routing_type: Mapped[str] = mapped_column(String(24), nullable=False, default="weighted")
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    comment: Mapped[str] = mapped_column(Text, nullable=False, default="")
    endpoints_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    associated_records_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        UTCDateTime, nullable=False, default=utc_now, onupdate=utc_now
    )


class HealthCheck(Base):
    __tablename__ = "health_checks"
    __table_args__ = (
        UniqueConstraint("owner_id", "name", name="uq_health_checks_owner_name"),
        CheckConstraint("protocol IN ('HTTP', 'HTTPS', 'TCP')", name="ck_health_checks_protocol"),
        CheckConstraint("port >= 1 AND port <= 65535", name="ck_health_checks_port"),
        CheckConstraint("interval_seconds IN (10, 30)", name="ck_health_checks_interval"),
        CheckConstraint(
            "failure_threshold >= 1 AND failure_threshold <= 10",
            name="ck_health_checks_threshold",
        ),
        CheckConstraint(
            "status IN ('healthy', 'unhealthy', 'impaired')",
            name="ck_health_checks_status",
        ),
        Index("ix_health_checks_owner_name", "owner_id", "name"),
    )

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: generate_prefixed_id("HC", 12),
    )
    owner_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    protocol: Mapped[str] = mapped_column(String(10), nullable=False, default="HTTPS")
    endpoint: Mapped[str] = mapped_column(String(255), nullable=False)
    port: Mapped[int] = mapped_column(Integer, nullable=False, default=443)
    path: Mapped[str] = mapped_column(String(255), nullable=False, default="/")
    interval_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    failure_threshold: Mapped[int] = mapped_column(Integer, nullable=False, default=3)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="healthy")
    last_checked_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utc_now)
    comment: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        UTCDateTime, nullable=False, default=utc_now, onupdate=utc_now
    )


class ResolverEndpoint(Base):
    __tablename__ = "resolver_endpoints"
    __table_args__ = (
        UniqueConstraint("owner_id", "name", name="uq_resolver_endpoints_owner_name"),
        CheckConstraint("direction IN ('INBOUND', 'OUTBOUND')", name="ck_resolver_ep_direction"),
        CheckConstraint(
            "status IN ('OPERATIONAL', 'CREATING', 'ACTION_NEEDED')",
            name="ck_resolver_ep_status",
        ),
        Index("ix_resolver_endpoints_owner_name", "owner_id", "name"),
    )

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: generate_prefixed_id("RSLV", 10),
    )
    owner_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    direction: Mapped[str] = mapped_column(String(16), nullable=False, default="INBOUND")
    vpc_id: Mapped[str] = mapped_column(String(64), nullable=False)
    ip_addresses_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="OPERATIONAL")
    comment: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        UTCDateTime, nullable=False, default=utc_now, onupdate=utc_now
    )


class ResolverRule(Base):
    __tablename__ = "resolver_rules"
    __table_args__ = (
        UniqueConstraint("owner_id", "name", name="uq_resolver_rules_owner_name"),
        CheckConstraint(
            "rule_type IN ('FORWARD', 'SYSTEM', 'RECURSIVE')",
            name="ck_resolver_rule_type",
        ),
        CheckConstraint("status IN ('COMPLETE', 'FAILED')", name="ck_resolver_rule_status"),
        Index("ix_resolver_rules_owner_name", "owner_id", "name"),
    )

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: generate_prefixed_id("RRUL", 10),
    )
    owner_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    domain_name: Mapped[str] = mapped_column(String(255), nullable=False)
    rule_type: Mapped[str] = mapped_column(String(16), nullable=False, default="FORWARD")
    resolver_endpoint_id: Mapped[Optional[str]] = mapped_column(  # noqa: UP007
        String(36),
        ForeignKey("resolver_endpoints.id", ondelete="SET NULL"),
        nullable=True,
    )
    target_ips_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    associated_vpcs_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="COMPLETE")
    comment: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        UTCDateTime, nullable=False, default=utc_now, onupdate=utc_now
    )


class DnsProfile(Base):
    __tablename__ = "dns_profiles"
    __table_args__ = (
        UniqueConstraint("owner_id", "name", name="uq_dns_profiles_owner_name"),
        CheckConstraint("status IN ('COMPLETE', 'FAILED')", name="ck_dns_profiles_status"),
        Index("ix_dns_profiles_owner_name", "owner_id", "name"),
    )

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: generate_prefixed_id("PROF", 10),
    )
    owner_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="COMPLETE")
    comment: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        UTCDateTime, nullable=False, default=utc_now, onupdate=utc_now
    )

    associations: Mapped[list[DnsProfileAssociation]] = relationship(
        back_populates="profile",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class DnsProfileAssociation(Base):
    __tablename__ = "dns_profile_associations"
    __table_args__ = (
        UniqueConstraint(
            "profile_id",
            "resource_type",
            "resource_id",
            name="uq_dns_profile_assoc_unique",
        ),
        CheckConstraint(
            "resource_type IN ('VPC', 'HOSTED_ZONE', 'RESOLVER_RULE', 'FIREWALL_RULE_GROUP')",
            name="ck_dns_profile_assoc_type",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    profile_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("dns_profiles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    resource_type: Mapped[str] = mapped_column(String(32), nullable=False)
    resource_id: Mapped[str] = mapped_column(String(128), nullable=False)
    resource_name: Mapped[str] = mapped_column(String(128), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utc_now)

    profile: Mapped[DnsProfile] = relationship(back_populates="associations")


DNS_RECORDS_CNAME_INSERT_TRIGGER_SQL = """
CREATE TRIGGER IF NOT EXISTS trg_dns_records_cname_insert
BEFORE INSERT ON dns_records
FOR EACH ROW
BEGIN
    SELECT RAISE(ABORT, 'CNAME_AT_ZONE_APEX')
    FROM hosted_zones
    WHERE hosted_zones.id = NEW.hosted_zone_id
      AND NEW.record_type = 'CNAME'
      AND NEW.normalized_name = hosted_zones.normalized_name;

    SELECT RAISE(ABORT, 'CNAME_CONFLICT')
    FROM dns_records
    WHERE dns_records.hosted_zone_id = NEW.hosted_zone_id
      AND dns_records.normalized_name = NEW.normalized_name
      AND (NEW.record_type = 'CNAME' OR dns_records.record_type = 'CNAME');
END;
"""

DNS_RECORDS_CNAME_UPDATE_TRIGGER_SQL = """
CREATE TRIGGER IF NOT EXISTS trg_dns_records_cname_update
BEFORE UPDATE ON dns_records
FOR EACH ROW
BEGIN
    SELECT RAISE(ABORT, 'CNAME_AT_ZONE_APEX')
    FROM hosted_zones
    WHERE hosted_zones.id = NEW.hosted_zone_id
      AND NEW.record_type = 'CNAME'
      AND NEW.normalized_name = hosted_zones.normalized_name;

    SELECT RAISE(ABORT, 'CNAME_CONFLICT')
    FROM dns_records
    WHERE dns_records.hosted_zone_id = NEW.hosted_zone_id
      AND dns_records.normalized_name = NEW.normalized_name
      AND dns_records.id != NEW.id
      AND (NEW.record_type = 'CNAME' OR dns_records.record_type = 'CNAME');
END;
"""

event.listen(
    DnsRecord.__table__,
    "after_create",
    DDL(DNS_RECORDS_CNAME_INSERT_TRIGGER_SQL).execute_if(dialect="sqlite"),
)
event.listen(
    DnsRecord.__table__,
    "after_create",
    DDL(DNS_RECORDS_CNAME_UPDATE_TRIGGER_SQL).execute_if(dialect="sqlite"),
)


@event.listens_for(HostedZone, "before_insert")
@event.listens_for(HostedZone, "before_update")
def _sync_hosted_zone_normalized_name(_mapper: Any, _connection: Any, target: HostedZone) -> None:
    """Always derive normalized_name from validated name on write, ignoring untrusted overrides."""
    normalized = normalize_hosted_zone_name(target.name)
    target.name = normalized
    target.normalized_name = normalized


@event.listens_for(DnsRecord, "before_insert")
@event.listens_for(DnsRecord, "before_update")
def _sync_dns_record_normalized_name(_mapper: Any, _connection: Any, target: DnsRecord) -> None:
    """Always derive normalized_name from validated name and verify values_json on write."""
    normalized = normalize_domain_name(target.name, allow_wildcard=True, allow_underscores=True)
    target.name = normalized
    target.normalized_name = normalized
    target.values_json = validate_values_json_payload(target.values_json)


_PROTECTED_DOMAIN_TABLES = frozenset({HostedZone.__tablename__, DnsRecord.__tablename__})
_PROTECTED_DOMAIN_COLUMNS = frozenset({"name", "normalized_name", "values_json"})


def _extract_updated_column_names(execute_state: ORMExecuteState) -> set[str]:
    """Extract column names targeted by a SQLAlchemy bulk UPDATE statement."""
    stmt = execute_state.statement
    updated: set[str] = set()

    values = getattr(stmt, "_values", None)
    if values:
        for col in values:
            updated.add(col.name if hasattr(col, "name") else str(col))

    multi_values = getattr(stmt, "_multi_values", None)
    if multi_values:
        for batch in multi_values:
            for row in batch:
                if isinstance(row, dict):
                    for col in row:
                        updated.add(col.name if hasattr(col, "name") else str(col))

    ordered_values = getattr(stmt, "_ordered_values", None)
    if ordered_values:
        for col, _val in ordered_values:
            updated.add(col.name if hasattr(col, "name") else str(col))

    params = execute_state.parameters
    if isinstance(params, dict):
        updated.update(str(k) for k in params)
    elif isinstance(params, (list, tuple)):
        for item in params:
            if isinstance(item, dict):
                updated.update(str(k) for k in item)

    return updated


@event.listens_for(Session, "do_orm_execute")
def _guard_bulk_domain_updates(execute_state: ORMExecuteState) -> None:
    """Reject bulk ORM UPDATE statements touching protected domain columns.

    SQLAlchemy bulk UPDATE statements bypass mapper validators and before_update hooks.
    Updates to ``name`` or ``normalized_name`` on HostedZone or DnsRecord must use
    instance-based ORM writes so strict FQDN validation and normalization always run.
    """
    if not execute_state.is_update:
        return

    table = getattr(execute_state.statement, "table", None)
    table_name = getattr(table, "name", None)
    if table_name not in _PROTECTED_DOMAIN_TABLES:
        return

    targeted_columns = _extract_updated_column_names(execute_state)
    forbidden = targeted_columns & _PROTECTED_DOMAIN_COLUMNS
    if forbidden:
        cols = ", ".join(sorted(forbidden))
        raise ValueError(
            f"Bulk UPDATE of protected domain column(s) ({cols}) on '{table_name}' is not "
            "permitted; use instance-based ORM updates so FQDN normalization is enforced."
        )
