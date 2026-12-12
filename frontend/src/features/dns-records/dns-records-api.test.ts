import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createDnsRecord,
  deleteDnsRecord,
  getDnsRecord,
  listDnsRecords,
  updateDnsRecord,
} from "./dns-records-api";

const sampleRecord = {
  id: "rec-1",
  hosted_zone_id: "Z001",
  name: "api.example.com",
  record_type: "A" as const,
  ttl: 300,
  values: ["203.0.113.10"],
  routing_policy: "simple" as const,
  comment: "Primary API",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

describe("dns-records-api fetch-level requests", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("lists DNS records with query params, credentials, and no duplicated /api/v1 prefix", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [sampleRecord],
          total: 1,
          page: 2,
          page_size: 10,
          total_pages: 1,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await listDnsRecords("Z001", {
      search: "  api  ",
      record_type: "A",
      sort_by: "ttl",
      sort_order: "desc",
      page: 2,
      page_size: 10,
    });

    expect(res.items).toHaveLength(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      "http://localhost:8000/api/v1/hosted-zones/Z001/records?search=api&record_type=A&sort_by=ttl&sort_order=desc&page=2&page_size=10"
    );
    expect(String(url)).not.toContain("/api/v1/api/v1");
    expect(init?.method).toBe("GET");
    expect(init?.credentials).toBe("include");
  });

  it("creates a DNS record via POST with credentials included", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(sampleRecord), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      })
    );

    await createDnsRecord("Z001", {
      name: "api.example.com",
      record_type: "A",
      ttl: 300,
      values: ["203.0.113.10"],
      routing_policy: "simple",
      comment: "Primary API",
    });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("http://localhost:8000/api/v1/hosted-zones/Z001/records");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    expect(JSON.parse(String(init?.body))).toEqual({
      name: "api.example.com",
      record_type: "A",
      ttl: 300,
      values: ["203.0.113.10"],
      routing_policy: "simple",
      comment: "Primary API",
    });
  });

  it("gets a single DNS record via GET with credentials included", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(sampleRecord), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const record = await getDnsRecord("Z001", "rec-1");
    expect(record.id).toBe("rec-1");

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      "http://localhost:8000/api/v1/hosted-zones/Z001/records/rec-1"
    );
    expect(init?.method).toBe("GET");
    expect(init?.credentials).toBe("include");
  });

  it("updates a DNS record via PATCH with only changed fields", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ...sampleRecord, ttl: 600 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    await updateDnsRecord("Z001", "rec-1", { ttl: 600 });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      "http://localhost:8000/api/v1/hosted-zones/Z001/records/rec-1"
    );
    expect(init?.method).toBe("PATCH");
    expect(init?.credentials).toBe("include");
    expect(JSON.parse(String(init?.body))).toEqual({ ttl: 600 });
  });

  it("rejects empty PATCH payloads without issuing a fetch call", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");

    await expect(updateDnsRecord("Z001", "rec-1", {})).rejects.toThrow(
      "At least one editable field"
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("deletes a DNS record via DELETE and handles 204 No Content", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 204 }));

    const result = await deleteDnsRecord("Z001", "rec-1");
    expect(result).toBeUndefined();

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      "http://localhost:8000/api/v1/hosted-zones/Z001/records/rec-1"
    );
    expect(init?.method).toBe("DELETE");
    expect(init?.credentials).toBe("include");
  });
});
