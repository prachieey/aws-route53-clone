import { afterEach, describe, expect, it, vi } from "vitest";
import { getCurrentUser, loginRequest, logoutRequest } from "./auth-api";

describe("auth-api fetch-level URL resolution", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls POST /api/v1/auth/login with credentials included and no duplicated prefix", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          user: {
            id: "u1",
            email: "admin@route53.local",
            full_name: "Route 53 Admin",
            created_at: "2026-01-01T00:00:00Z",
          },
          expires_at: "2026-01-02T00:00:00Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    await loginRequest({
      email: "admin@route53.local",
      password: "Password123!",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("http://localhost:8000/api/v1/auth/login");
    expect(String(url)).not.toContain("/api/v1/api/v1");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
  });

  it("calls POST /api/v1/auth/logout with credentials included and no duplicated prefix", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ message: "Signed out successfully." }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    await logoutRequest();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("http://localhost:8000/api/v1/auth/logout");
    expect(String(url)).not.toContain("/api/v1/api/v1");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
  });

  it("calls GET /api/v1/auth/me with credentials included and no duplicated prefix", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          id: "u1",
          email: "admin@route53.local",
          full_name: "Route 53 Admin",
          created_at: "2026-01-01T00:00:00Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    await getCurrentUser();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("http://localhost:8000/api/v1/auth/me");
    expect(String(url)).not.toContain("/api/v1/api/v1");
    expect(init?.method).toBe("GET");
    expect(init?.credentials).toBe("include");
  });
});
