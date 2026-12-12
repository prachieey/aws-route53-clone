from __future__ import annotations

from fastapi.testclient import TestClient


def _login_demo(client: TestClient) -> None:
    res = client.post(
        "/api/v1/auth/login",
        json={"email": "demo@route53.local", "password": "DemoPassword!123"},
    )
    assert res.status_code == 200


def test_resolver_endpoints_and_rules_crud(client: TestClient) -> None:
    assert client.get("/api/v1/resolver/endpoints").status_code == 401
    _login_demo(client)

    ep_res = client.post(
        "/api/v1/resolver/endpoints",
        json={
            "name": "corp-outbound-ep",
            "direction": "OUTBOUND",
            "vpc_id": "vpc-0a1b2c3d",
            "ip_addresses": ["10.0.1.10", "10.0.2.10"],
            "status": "OPERATIONAL",
            "comment": "Outbound VPC resolver",
        },
    )
    assert ep_res.status_code == 201
    ep = ep_res.json()
    assert ep["id"].startswith("RSLV")

    rule_res = client.post(
        "/api/v1/resolver/rules",
        json={
            "name": "corp-internal-forward",
            "domain_name": "corp.internal.",
            "rule_type": "FORWARD",
            "resolver_endpoint_id": ep["id"],
            "target_ips": ["10.20.0.53"],
            "associated_vpcs": ["vpc-0a1b2c3d", "vpc-9f8e7d6c"],
            "comment": "Forward corp.internal to on-prem",
        },
    )
    assert rule_res.status_code == 201
    rule = rule_res.json()
    assert rule["id"].startswith("RRUL")
    assert rule["domain_name"] == "corp.internal"
    assert rule["resolver_endpoint_id"] == ep["id"]

    # Update rule associations
    patch_rule = client.patch(
        f"/api/v1/resolver/rules/{rule['id']}",
        json={"associated_vpcs": ["vpc-0a1b2c3d"]},
    )
    assert patch_rule.status_code == 200
    assert patch_rule.json()["associated_vpcs"] == ["vpc-0a1b2c3d"]

    # Delete endpoint sets rule's resolver_endpoint_id to None
    assert client.delete(f"/api/v1/resolver/endpoints/{ep['id']}").status_code == 204
    rules_list = client.get("/api/v1/resolver/rules").json()
    assert rules_list["items"][0]["resolver_endpoint_id"] is None

    # Delete rule
    assert client.delete(f"/api/v1/resolver/rules/{rule['id']}").status_code == 204
