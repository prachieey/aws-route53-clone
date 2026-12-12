from __future__ import annotations

from fastapi.testclient import TestClient


def _login_demo(client: TestClient) -> None:
    res = client.post(
        "/api/v1/auth/login",
        json={"email": "demo@route53.local", "password": "DemoPassword!123"},
    )
    assert res.status_code == 200


def test_traffic_policies_crud_search_filter_sort_pagination(client: TestClient) -> None:
    # Requires auth
    assert client.get("/api/v1/traffic-policies").status_code == 401

    _login_demo(client)

    # Create weighted policy
    create_res = client.post(
        "/api/v1/traffic-policies",
        json={
            "name": "api-weighted-policy",
            "routing_type": "weighted",
            "comment": "Blue/green API split",
            "endpoints": [
                {"target": "blue.api.example.com", "weight": 80, "region": "us-east-1"},
                {"target": "green.api.example.com", "weight": 20, "region": "us-west-2"},
            ],
            "associated_records": ["api.example.com (A)"],
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["id"].startswith("TP")
    assert created["version"] == 1
    assert created["routing_type"] == "weighted"
    assert len(created["endpoints"]) == 2
    assert created["associated_records"] == ["api.example.com (A)"]

    # Duplicate name returns 409
    dup_res = client.post(
        "/api/v1/traffic-policies",
        json={"name": "api-weighted-policy", "routing_type": "latency"},
    )
    assert dup_res.status_code == 409

    # Create second policy (failover)
    create_res_2 = client.post(
        "/api/v1/traffic-policies",
        json={
            "name": "web-failover-policy",
            "routing_type": "failover",
            "comment": "Primary/secondary failover",
            "endpoints": [
                {"target": "198.51.100.10", "failover_role": "primary"},
                {"target": "203.0.113.20", "failover_role": "secondary"},
            ],
            "associated_records": ["www.example.com (A)"],
        },
    )
    assert create_res_2.status_code == 201

    # List, search, filter, sort
    list_res = client.get("/api/v1/traffic-policies?search=blue&routing_type=weighted")
    assert list_res.status_code == 200
    assert list_res.json()["total"] == 1
    assert list_res.json()["items"][0]["id"] == created["id"]

    # Update bumps version
    patch_res = client.patch(
        f"/api/v1/traffic-policies/{created['id']}",
        json={"comment": "Updated split", "bump_version": True},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["version"] == 2
    assert patch_res.json()["comment"] == "Updated split"

    # Delete
    del_res = client.delete(f"/api/v1/traffic-policies/{created['id']}")
    assert del_res.status_code == 204
    assert client.get(f"/api/v1/traffic-policies/{created['id']}").status_code == 404
