from __future__ import annotations

from fastapi.testclient import TestClient


def _login_demo(client: TestClient) -> None:
    res = client.post(
        "/api/v1/auth/login",
        json={"email": "demo@route53.local", "password": "DemoPassword!123"},
    )
    assert res.status_code == 200


def test_health_checks_crud_summary_and_filters(client: TestClient) -> None:
    assert client.get("/api/v1/health-checks").status_code == 401
    _login_demo(client)

    res1 = client.post(
        "/api/v1/health-checks",
        json={
            "name": "primary-api-check",
            "protocol": "HTTPS",
            "endpoint": "api.example.com",
            "port": 443,
            "path": "/health",
            "interval_seconds": 30,
            "failure_threshold": 3,
            "status": "healthy",
            "comment": "Primary HTTPS health check",
        },
    )
    assert res1.status_code == 201
    hc1 = res1.json()
    assert hc1["id"].startswith("HC")
    assert hc1["status"] == "healthy"

    # Summary counts
    sum_res = client.get("/api/v1/health-checks/summary")
    assert sum_res.status_code == 200
    assert sum_res.json() == {"total": 1, "healthy": 1, "unhealthy": 0, "impaired": 0}

    # Toggle status to unhealthy
    patch_res = client.patch(
        f"/api/v1/health-checks/{hc1['id']}",
        json={"status": "unhealthy"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "unhealthy"

    sum_res_2 = client.get("/api/v1/health-checks/summary")
    assert sum_res_2.json() == {"total": 1, "healthy": 0, "unhealthy": 1, "impaired": 0}

    # Filter by status
    list_res = client.get("/api/v1/health-checks?status=unhealthy&protocol=HTTPS")
    assert list_res.status_code == 200
    assert list_res.json()["total"] == 1

    # Delete
    assert client.delete(f"/api/v1/health-checks/{hc1['id']}").status_code == 204
    assert client.get("/api/v1/health-checks/summary").json()["total"] == 0
