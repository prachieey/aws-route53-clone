from __future__ import annotations

import json
from datetime import timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import hash_password, verify_password
from app.db.models import (
    DnsRecord,
    HostedZone,
    User,
    UserSession,
    normalize_domain_name,
    utc_now,
)
from app.db.seed import seed_demo_user
from app.main import create_app


@pytest.mark.parametrize(
    "malformed",
    [
        "",
        "   ",
        "example.com...",
        "example.com..",
        ".example.com",
        "a..b.example.com",
        "-bad.example.com",
        "bad-.example.com",
        "localhost",
        "bad domain.com",
        "a" * 64 + ".com",
    ],
)
def test_normalize_domain_name_rejects_malformed_fqdns(malformed: str) -> None:
    with pytest.raises(ValueError):
        normalize_domain_name(malformed)


def test_domain_normalization_enforced_on_hosted_zone_and_dns_record(client: TestClient) -> None:
    session_factory = client.app.state.session_factory
    with session_factory() as db:
        owner = User(
            email="norm@example.com",
            full_name="Norm User",
            password_hash=hash_password("Pass!123", iterations=100_000),
        )
        db.add(owner)
        db.commit()

        # Supplying an inconsistent normalized_name must be overridden by the trusted write path.
        zone = HostedZone(
            owner_id=owner.id,
            name="Example.COM.",
            normalized_name="spoofed.other.com",
            zone_type="public",
        )
        db.add(zone)
        db.commit()
        db.refresh(zone)

        assert zone.name == "example.com"
        assert zone.normalized_name == "example.com"

        # Case difference + trailing dot for the same owner must collide on uniqueness.
        duplicate = HostedZone(
            owner_id=owner.id,
            name="EXAMPLE.com",
            normalized_name="different-spoof.com",
            zone_type="private",
        )
        db.add(duplicate)
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        # Malformed HostedZone names must be rejected.
        with pytest.raises(ValueError):
            HostedZone(owner_id=owner.id, name="example.com...", zone_type="public")

        with pytest.raises(ValueError):
            HostedZone(owner_id=owner.id, name="*.example.com", zone_type="public")

        # DnsRecord also derives normalized_name safely and permits wildcard/underscore labels.
        record = DnsRecord(
            hosted_zone_id=zone.id,
            name="_SIP._TCP.Example.COM.",
            normalized_name="untrusted.override.com",
            record_type="SRV",
            ttl=300,
            values_json=json.dumps(["10 5 5060 sip.example.com."]),
        )
        wildcard_record = DnsRecord(
            hosted_zone_id=zone.id,
            name="*.Example.COM.",
            record_type="A",
            ttl=300,
            values_json=json.dumps(["203.0.113.10"]),
        )
        db.add_all([record, wildcard_record])
        db.commit()
        db.refresh(record)
        db.refresh(wildcard_record)

        assert record.name == "_sip._tcp.example.com"
        assert record.normalized_name == "_sip._tcp.example.com"
        assert wildcard_record.name == "*.example.com"
        assert wildcard_record.normalized_name == "*.example.com"

        # Malformed DnsRecord names must be rejected.
        with pytest.raises(ValueError):
            DnsRecord(
                hosted_zone_id=zone.id,
                name="bad.example.com...",
                record_type="A",
                ttl=300,
                values_json=json.dumps(["203.0.113.10"]),
            )


def test_bulk_orm_update_cannot_bypass_domain_normalization(client: TestClient) -> None:
    session_factory = client.app.state.session_factory
    with session_factory() as db:
        owner = User(
            email="bulk@example.com",
            full_name="Bulk User",
            password_hash=hash_password("BulkPass!1", iterations=100_000),
        )
        db.add(owner)
        db.flush()

        zone = HostedZone(owner_id=owner.id, name="valid.example.com", zone_type="public")
        db.add(zone)
        db.flush()

        record = DnsRecord(
            hosted_zone_id=zone.id,
            name="api.valid.example.com",
            record_type="A",
            ttl=300,
            values_json=json.dumps(["203.0.113.10"]),
        )
        db.add(record)
        db.commit()
        zone_id, record_id = zone.id, record.id

    with session_factory() as db:
        # Reproduce exact bulk UPDATE bypass attempts on HostedZone.
        with pytest.raises(ValueError, match="Bulk UPDATE of protected domain column"):
            db.execute(
                update(HostedZone)
                .where(HostedZone.id == zone_id)
                .values(name="EXAMPLE.COM.", normalized_name="spoofed.example")
            )

        with pytest.raises(ValueError, match="Bulk UPDATE of protected domain column"):
            db.execute(
                update(HostedZone)
                .where(HostedZone.id == zone_id)
                .values(normalized_name="spoofed.example")
            )

        with pytest.raises(ValueError, match="Bulk UPDATE of protected domain column"):
            db.execute(
                update(HostedZone),
                [{"id": zone_id, "name": "EXAMPLE.COM.", "normalized_name": "spoofed.example"}],
            )

        # Reproduce bulk UPDATE bypass attempts on DnsRecord.
        with pytest.raises(ValueError, match="Bulk UPDATE of protected domain column"):
            db.execute(
                update(DnsRecord)
                .where(DnsRecord.id == record_id)
                .values(name="SPOOF.EXAMPLE.COM.", normalized_name="other.example")
            )

        # Raw SQL bypass with mismatched values is blocked by SQLite CHECK constraint.
        with pytest.raises(IntegrityError):
            db.execute(
                text(
                    "UPDATE hosted_zones SET name = 'EXAMPLE.COM.', "
                    "normalized_name = 'spoofed.example' WHERE id = :zone_id"
                ),
                {"zone_id": zone_id},
            )
            db.commit()
        db.rollback()

        # Raw SQL bypass with matching malformed values is also blocked by SQLite UDF CHECK.
        with pytest.raises(IntegrityError):
            db.execute(
                text(
                    "UPDATE hosted_zones SET name = 'bad domain.com', "
                    "normalized_name = 'bad domain.com' WHERE id = :zone_id"
                ),
                {"zone_id": zone_id},
            )
            db.commit()
        db.rollback()

        with pytest.raises(IntegrityError):
            db.execute(
                text(
                    "UPDATE dns_records SET name = 'bad domain.com', "
                    "normalized_name = 'bad domain.com' WHERE id = :record_id"
                ),
                {"record_id": record_id},
            )
            db.commit()
        db.rollback()

        # Session.bulk_update_mappings with matching malformed values is blocked at DB level.
        with pytest.raises(IntegrityError):
            db.bulk_update_mappings(
                HostedZone,
                [{"id": zone_id, "name": "bad domain.com", "normalized_name": "bad domain.com"}],
            )
            db.commit()
        db.rollback()

        with pytest.raises(IntegrityError):
            db.bulk_update_mappings(
                DnsRecord,
                [
                    {
                        "id": record_id,
                        "name": "bad domain.com",
                        "normalized_name": "bad domain.com",
                    }
                ],
            )
            db.commit()
        db.rollback()

    # Core Connection UPDATE with matching malformed values is blocked at DB level.
    engine = client.app.state.engine
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(
            HostedZone.__table__.update()
            .where(HostedZone.__table__.c.id == zone_id)
            .values(name="bad domain.com", normalized_name="bad domain.com")
        )

    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(
            DnsRecord.__table__.update()
            .where(DnsRecord.__table__.c.id == record_id)
            .values(name="example.com...", normalized_name="example.com...")
        )

    # Verify database values remained completely unchanged after all rejected attempts.
    with session_factory() as verify_db:
        unchanged_zone = verify_db.get(HostedZone, zone_id)
        unchanged_record = verify_db.get(DnsRecord, record_id)
        assert unchanged_zone is not None
        assert unchanged_zone.name == "valid.example.com"
        assert unchanged_zone.normalized_name == "valid.example.com"
        assert unchanged_record is not None
        assert unchanged_record.name == "api.valid.example.com"
        assert unchanged_record.normalized_name == "api.valid.example.com"

        # Normal instance-based ORM updates and non-protected bulk updates continue to work.
        unchanged_zone.name = "Updated.Example.COM."
        unchanged_record.name = "V2.Updated.Example.COM."
        verify_db.commit()
        verify_db.refresh(unchanged_zone)
        verify_db.refresh(unchanged_record)
        assert unchanged_zone.name == "updated.example.com"
        assert unchanged_zone.normalized_name == "updated.example.com"
        assert unchanged_record.name == "v2.updated.example.com"
        assert unchanged_record.normalized_name == "v2.updated.example.com"

        verify_db.execute(
            update(HostedZone).where(HostedZone.id == zone_id).values(comment="Updated comment")
        )
        verify_db.commit()
        verify_db.refresh(unchanged_zone)
        assert unchanged_zone.comment == "Updated comment"


def test_hosted_zone_uniqueness_is_scoped_per_owner(client: TestClient) -> None:
    session_factory = client.app.state.session_factory
    with session_factory() as db:
        owner_one = User(
            email="owner1@example.com",
            full_name="Owner One",
            password_hash=hash_password("Pass1!", iterations=100_000),
        )
        owner_two = User(
            email="owner2@example.com",
            full_name="Owner Two",
            password_hash=hash_password("Pass2!", iterations=100_000),
        )
        db.add_all([owner_one, owner_two])
        db.commit()

        zone_one = HostedZone(
            owner_id=owner_one.id,
            name="Example.COM.",
            zone_type="public",
        )
        zone_two = HostedZone(
            owner_id=owner_two.id,
            name="example.com",
            zone_type="private",
        )
        db.add_all([zone_one, zone_two])
        db.commit()

        assert zone_one.id.startswith("Z")
        assert zone_two.id.startswith("Z")
        assert zone_one.normalized_name == "example.com"
        assert zone_two.normalized_name == "example.com"


def test_sqlite_database_level_on_delete_cascade(client: TestClient) -> None:
    """Verify SQLite ON DELETE CASCADE using direct SQL deletes without ORM relationship loads."""
    session_factory = client.app.state.session_factory

    with session_factory() as setup_db:
        user = User(
            email="cascade@example.com",
            full_name="Cascade User",
            password_hash=hash_password("CascadePass!1", iterations=100_000),
        )
        setup_db.add(user)
        setup_db.flush()

        user_session = UserSession(
            user_id=user.id,
            token_hash="a" * 64,
            expires_at=utc_now() + timedelta(hours=1),
        )
        zone = HostedZone(
            owner_id=user.id,
            name="app.example.com",
            zone_type="public",
        )
        setup_db.add_all([user_session, zone])
        setup_db.flush()

        record = DnsRecord(
            hosted_zone_id=zone.id,
            name="api.app.example.com",
            record_type="A",
            ttl=300,
            values_json=json.dumps(["203.0.113.10"]),
        )
        setup_db.add(record)
        setup_db.commit()
        user_id = user.id
        zone_id = zone.id

    # Execute a bulk SQL DELETE on hosted_zones in a fresh session (no ORM objects loaded).
    with session_factory() as delete_zone_db:
        delete_zone_db.execute(delete(HostedZone).where(HostedZone.id == zone_id))
        delete_zone_db.commit()

    with session_factory() as verify_db:
        remaining_records = verify_db.scalars(
            select(DnsRecord).where(DnsRecord.hosted_zone_id == zone_id)
        ).all()
        assert remaining_records == []

    # Execute a bulk SQL DELETE on users in a fresh session to verify sessions cascade.
    with session_factory() as delete_user_db:
        delete_user_db.execute(delete(User).where(User.id == user_id))
        delete_user_db.commit()

    with session_factory() as verify_db:
        remaining_sessions = verify_db.scalars(
            select(UserSession).where(UserSession.user_id == user_id)
        ).all()
        assert remaining_sessions == []


def test_deleting_user_cascades_hosted_zones_dns_records_and_sessions(
    client: TestClient,
) -> None:
    """Deleting a User via direct SQL must cascade to sessions, hosted_zones, and dns_records."""
    session_factory = client.app.state.session_factory

    with session_factory() as setup_db:
        user = User(
            email="full-cascade@example.com",
            full_name="Full Cascade User",
            password_hash=hash_password("FullCascade!1", iterations=100_000),
        )
        setup_db.add(user)
        setup_db.flush()

        user_session = UserSession(
            user_id=user.id,
            token_hash="c" * 64,
            expires_at=utc_now() + timedelta(hours=1),
        )
        zone = HostedZone(
            owner_id=user.id,
            name="full-cascade.example.com",
            zone_type="public",
        )
        setup_db.add_all([user_session, zone])
        setup_db.flush()

        record = DnsRecord(
            hosted_zone_id=zone.id,
            name="www.full-cascade.example.com",
            record_type="A",
            ttl=300,
            values_json=json.dumps(["203.0.113.20"]),
        )
        setup_db.add(record)
        setup_db.commit()
        user_id, zone_id = user.id, zone.id

    with session_factory() as delete_db:
        delete_db.execute(delete(User).where(User.id == user_id))
        delete_db.commit()

    with session_factory() as verify_db:
        assert (
            verify_db.scalars(select(UserSession).where(UserSession.user_id == user_id)).all() == []
        )
        assert (
            verify_db.scalars(select(HostedZone).where(HostedZone.owner_id == user_id)).all() == []
        )
        assert (
            verify_db.scalars(select(DnsRecord).where(DnsRecord.hosted_zone_id == zone_id)).all()
            == []
        )


def test_sqlite_timestamps_reload_as_utc_aware(client: TestClient) -> None:
    session_factory = client.app.state.session_factory
    with session_factory() as db:
        user = User(
            email="utc@example.com",
            full_name="UTC User",
            password_hash=hash_password("UtcPass!1", iterations=100_000),
        )
        db.add(user)
        db.flush()

        user_session = UserSession(
            user_id=user.id,
            token_hash="b" * 64,
            expires_at=utc_now() + timedelta(hours=2),
        )
        zone = HostedZone(
            owner_id=user.id,
            name="utc.example.com",
            zone_type="public",
        )
        db.add_all([user_session, zone])
        db.flush()

        record = DnsRecord(
            hosted_zone_id=zone.id,
            name="www.utc.example.com",
            record_type="A",
            ttl=300,
            values_json=json.dumps(["198.51.100.1"]),
        )
        db.add(record)
        db.commit()
        user_id, session_id, zone_id, record_id = user.id, user_session.id, zone.id, record.id

    with session_factory() as fresh_db:
        loaded_user = fresh_db.get(User, user_id)
        loaded_session = fresh_db.get(UserSession, session_id)
        loaded_zone = fresh_db.get(HostedZone, zone_id)
        loaded_record = fresh_db.get(DnsRecord, record_id)

        assert loaded_user is not None and loaded_user.created_at.tzinfo == timezone.utc
        assert loaded_user.updated_at.tzinfo == timezone.utc
        assert loaded_session is not None and loaded_session.expires_at.tzinfo == timezone.utc
        assert loaded_session.created_at.tzinfo == timezone.utc
        assert loaded_zone is not None and loaded_zone.created_at.tzinfo == timezone.utc
        assert loaded_record is not None and loaded_record.created_at.tzinfo == timezone.utc


def test_demo_seeding_is_idempotent_and_preserves_existing_password(tmp_path: Path) -> None:
    db_file = tmp_path / "seed_test.db"
    initial_settings = Settings(
        app_env="test",
        database_url=f"sqlite:///{db_file}",
        pbkdf2_iterations=100_000,
        demo_user_email="admin@route53.local",
        demo_user_password="InitialPassword!1",
        demo_user_name="Initial Admin",
    )

    app_one = create_app(settings=initial_settings)
    with TestClient(app_one), app_one.state.session_factory() as db:
        user_after_first = db.scalar(select(User).where(User.email == "admin@route53.local"))
        assert user_after_first is not None
        original_hash = user_after_first.password_hash

    changed_settings = Settings(
        app_env="test",
        database_url=f"sqlite:///{db_file}",
        pbkdf2_iterations=100_000,
        demo_user_email="admin@route53.local",
        demo_user_password="DifferentPassword!2",
        demo_user_name="Changed Name",
    )
    app_two = create_app(settings=changed_settings)
    with TestClient(app_two), app_two.state.session_factory() as db:
        users = db.scalars(select(User).where(User.email == "admin@route53.local")).all()
        assert len(users) == 1
        assert users[0].password_hash == original_hash
        assert verify_password("InitialPassword!1", users[0].password_hash) is True
        assert verify_password("DifferentPassword!2", users[0].password_hash) is False

        empty_pw_settings = Settings(
            app_env="test",
            database_url=f"sqlite:///{db_file}",
            demo_user_email="nobody@route53.local",
            demo_user_password="",
        )
        assert seed_demo_user(db, empty_pw_settings) is None
        assert db.scalar(select(User).where(User.email == "nobody@route53.local")) is None


def test_demo_seeding_handles_concurrent_insert_race(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Simulate a concurrent startup race where another worker inserts the demo user first."""
    db_file = tmp_path / "race_seed.db"
    settings = Settings(
        app_env="test",
        database_url=f"sqlite:///{db_file}",
        pbkdf2_iterations=100_000,
        demo_user_email="race@route53.local",
        demo_user_password="FirstWorkerPassword!1",
        demo_user_name="Race Admin",
    )

    app = create_app(settings=settings)
    with TestClient(app):
        session_factory = app.state.session_factory
        with session_factory() as db:
            first_user = db.scalar(select(User).where(User.email == "race@route53.local"))
            assert first_user is not None
            original_hash = first_user.password_hash

            # Force the initial existence check to return None (simulating a concurrent worker
            # checking before the first worker committed), then allow the post-rollback re-read.
            real_scalar = Session.scalar
            calls = {"count": 0}

            def racing_scalar(self: Session, statement: object, *args: object, **kwargs: object):
                calls["count"] += 1
                if calls["count"] == 1:
                    return None
                return real_scalar(self, statement, *args, **kwargs)  # type: ignore[arg-type]

            monkeypatch.setattr(Session, "scalar", racing_scalar)

            competing_settings = Settings(
                app_env="test",
                database_url=f"sqlite:///{db_file}",
                pbkdf2_iterations=100_000,
                demo_user_email="race@route53.local",
                demo_user_password="SecondWorkerPassword!2",
                demo_user_name="Competing Admin",
            )
            recovered = seed_demo_user(db, competing_settings)

            assert recovered is not None
            assert recovered.id == first_user.id
            assert recovered.password_hash == original_hash
            assert verify_password("FirstWorkerPassword!1", recovered.password_hash) is True
