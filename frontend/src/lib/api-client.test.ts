import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, getHealth } from "@/lib/api-client";

describe("api-client", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns parsed JSON payload for successful health check", async () => {
    const mockPayload = {
      status: "ok",
      service: "AWS Route 53 Clone API",
      environment: "development",
      database: "connected",
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(mockPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const result = await getHealth();

    expect(result).toEqual(mockPayload);
    expect(fetchSpy).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/health",
      expect.objectContaining({
        method: "GET",
        credentials: "include",
      }),
    );
  });

  it("normalizes structured backend errors into ApiError", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          code: "VALIDATION_ERROR",
          message: "Invalid input",
          details: [{ field: "name" }],
        }),
        {
          status: 422,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );

    await expect(getHealth()).rejects.toMatchObject({
      name: "ApiError",
      status: 422,
      code: "VALIDATION_ERROR",
      message: "Invalid input",
    });

    await expect(getHealth()).rejects.toBeInstanceOf(ApiError);
  });
});
