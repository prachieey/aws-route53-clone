from __future__ import annotations

from fastapi.testclient import TestClient


def _login_demo(client: TestClient) -> None:
    res = client.post(
        "/api/v1/auth/login",
        json={"email": "demo@route53.local", "password": "DemoPassword!123"},
    )
    assert res.status_code == 200


def test_profiles_and_associations_crud(client: TestClient) -> None:
    assert client.get("/api/v1/profiles").status_code == 401
    _login_demo(client)

    prof_res = client.post(
        "/api/v1/profiles",
        json={"name": "prod-vpc-profile", "comment": "Shared VPC DNS profile"},
    )
    assert prof_res.status_code == 201
    profile = prof_res.json()
    assert profile["id"].startswith("PROF")
    assert profile["association_count"] == 0

    assoc_res = client.post(
        f"/api/v1/profiles/{profile['id']}/associations",
        json={
            "resource_type": "VPC",
            "resource_id": "vpc-0a1b2c3d",
            "resource_name": "prod-main-vpc",
        },
    )
    assert assoc_res.status_code == 201
    assoc = assoc_res.json()

    get_res = client.get(f"/api/v1/profiles/{profile['id']}")
    assert get_res.status_code == 200
    assert get_res.json()["association_count"] == 1

    # Remove association
    del_assoc = client.delete(f"/api/v1/profiles/{profile['id']}/associations/{assoc['id']}")
    assert del_assoc.status_code == 204
    assert client.get(f"/api/v1/profiles/{profile['id']}").json()["association_count"] == 0

    # Delete profile
    assert client.delete(f"/api/v1/profiles/{profile['id']}").status_code == 204
