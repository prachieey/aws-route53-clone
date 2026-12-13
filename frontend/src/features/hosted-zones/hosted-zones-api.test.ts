import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createHostedZone,
  deleteHostedZone,
  getHostedZone,
  listHostedZones,
  updateHostedZone,
} from "./hosted-zones-api";

const sampleZone = {
  id: "Z0123456789ABCDEF",
  owner_id: "user-1",
  name: "example.com",
  zone_type: "public" as const,
  comment: "Primary domain",
  nameservers: [
    "ns-101.awsdns-12.com",
    "ns-612.awsdns-25.net",
    "ns-1123.awsdns-38.org",
    "ns-1634.awsdns-50.co.uk",
  ],
  record_count: 2,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
};

describe("hosted-zones-api fetch-level requests", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("lists hosted zones with query params, credentials, and no duplicated /api/v1 prefix", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [sampleZone],
          total: 1,
          page: 2,
          page_size: 10,
          total_pages: 1,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await listHostedZones({
      search: "  example  ",
      zone_type: "public",
      sort_by: "name",
      sort_order: "asc",
      page: 2,
      page_size: 10,
    });

    expect(res.items).toHaveLength(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      "http://localhost:8000/api/v1/hosted-zones?search=example&zone_type=public&sort_by=name&sort_order=asc&page=2&page_size=10"
    );
    expect(String(url)).not.toContain("/api/v1/api/v1");
    expect(init?.method).toBe("GET");
    expect(init?.credentials).toBe("include");
  });

  it("creates a hosted zone with POST /api/v1/hosted-zones and zone_type field", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(sampleZone), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      })
    );

    await createHostedZone({
      name: "example.com",
      zone_type: "private",
      comment: "Internal",
    });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("http://localhost:8000/api/v1/hosted-zones");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    expect(JSON.parse(String(init?.body))).toEqual({
      name: "example.com",
      zone_type: "private",
      comment: "Internal",
    });
  });

  it("fetches a hosted zone detail via GET /api/v1/hosted-zones/{id}", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(sampleZone), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const zone = await getHostedZone("Z0123456789ABCDEF");
    expect(zone.name).toBe("example.com");

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      "http://localhost:8000/api/v1/hosted-zones/Z0123456789ABCDEF"
    );
    expect(init?.method).toBe("GET");
    expect(init?.credentials).toBe("include");
  });

  it("updates a hosted zone via PATCH without sending name", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ...sampleZone, comment: "Updated" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    await updateHostedZone("Z0123456789ABCDEF", { comment: "Updated" });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      "http://localhost:8000/api/v1/hosted-zones/Z0123456789ABCDEF"
    );
    expect(init?.method).toBe("PATCH");
    expect(init?.credentials).toBe("include");
    const parsed = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(parsed).toEqual({ comment: "Updated" });
    expect("name" in parsed).toBe(false);
  });

  it("updates a hosted zone with zone_type only via PATCH", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ...sampleZone, zone_type: "private" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    await updateHostedZone("Z0123456789ABCDEF", { zone_type: "private" });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      "http://localhost:8000/api/v1/hosted-zones/Z0123456789ABCDEF"
    );
    expect(init?.method).toBe("PATCH");
    expect(init?.credentials).toBe("include");
    expect(JSON.parse(String(init?.body))).toEqual({ zone_type: "private" });
  });

  it("rejects empty PATCH payloads without issuing a fetch request", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");

    await expect(updateHostedZone("Z0123456789ABCDEF", {})).rejects.toThrow(
      "At least one editable field ('zone_type' or 'comment') must be provided."
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("deletes a hosted zone via DELETE and handles 204 No Content", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status: 204 })
    );

    const result = await deleteHostedZone("Z0123456789ABCDEF");
    expect(result).toBeUndefined();

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      "http://localhost:8000/api/v1/hosted-zones/Z0123456789ABCDEF"
    );
    expect(init?.method).toBe("DELETE");
    expect(init?.credentials).toBe("include");
  });
});
