from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import auth, dns_records, health, hosted_zones, zone_transfer

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(hosted_zones.router)
api_router.include_router(zone_transfer.router)
api_router.include_router(dns_records.router)
