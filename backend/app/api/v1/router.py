from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import (
    auth,
    dns_records,
    health,
    health_checks,
    hosted_zones,
    profiles,
    resolver,
    traffic_policies,
    zone_transfer,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(hosted_zones.router)
api_router.include_router(zone_transfer.router)
api_router.include_router(dns_records.router)
api_router.include_router(traffic_policies.router)
api_router.include_router(health_checks.router)
api_router.include_router(resolver.router)
api_router.include_router(profiles.router)
