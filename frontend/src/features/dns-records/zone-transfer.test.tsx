import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToastProvider } from "@/components/ui";
import { AuthProvider, type AuthUser } from "@/features/auth";
import * as authApi from "@/features/auth/auth-api";
import type { HostedZone } from "@/features/hosted-zones";
import { BindImportModal } from "./BindImportModal";
import { DnsRecordsSection } from "./DnsRecordsSection";
import * as dnsRecordsApi from "./dns-records-api";
import type { BindImportResponse, DnsRecord } from "./types";

const sampleUser: AuthUser = {
  id: "user-1",
  email: "admin@route53.local",
  full_name: "Route 53 Admin",
  created_at: "2026-01-01T00:00:00Z",
};

const sampleZone: HostedZone = {
  id: "Z0123456789ABCDEF",
  owner_id: "user-1",
  name: "example.com",
  comment: "Primary domain",
  zone_type: "public",
  nameservers: [
    "ns-101.awsdns-12.com",
    "ns-612.awsdns-25.net",
    "ns-1123.awsdns-38.org",
    "ns-1634.awsdns-50.co.uk",
  ],
  record_count: 2,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const sampleRecords: DnsRecord[] = [
  {
    id: "rec-1",
    hosted_zone_id: sampleZone.id,
    name: "example.com",
    record_type: "A",
    ttl: 300,
    values: ["203.0.113.10"],
    routing_policy: "simple",
    comment: "Apex A",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "rec-2",
    hosted_zone_id: sampleZone.id,
    name: "www.example.com",
    record_type: "CNAME",
    ttl: 300,
    values: ["app.example.net"],
    routing_policy: "simple",
    comment: "WWW alias",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

describe("Bulk Operations, BIND Import, and Export", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authApi, "getCurrentUser").mockResolvedValue(sampleUser);
    vi.spyOn(dnsRecordsApi, "listDnsRecords").mockResolvedValue({
      items: sampleRecords,
      total: sampleRecords.length,
      page: 1,
      page_size: 20,
      total_pages: 1,
    });
  });

  it("supports multi-select, bulk export, and bulk delete with confirmation", async () => {
    const user = userEvent.setup();
    const onCountChange = vi.fn();

    const exportSpy = vi
      .spyOn(dnsRecordsApi, "exportHostedZone")
      .mockResolvedValue("example.com.json");
    const bulkDeleteSpy = vi
      .spyOn(dnsRecordsApi, "bulkDeleteDnsRecords")
      .mockResolvedValue({
        deleted_ids: ["rec-1", "rec-2"],
        not_found_ids: [],
        deleted_count: 2,
      });

    render(
      <ToastProvider>
        <AuthProvider>
          <DnsRecordsSection
            zone={sampleZone}
            onRecordCountChange={onCountChange}
          />
        </AuthProvider>
      </ToastProvider>
    );

    await screen.findByText("www.example.com");

    // Select all records on the page
    await user.click(
      screen.getByRole("checkbox", { name: "Select all records on this page" })
    );

    expect(screen.getByRole("button", { name: "Edit record" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Export selected records" })
    ).toBeEnabled();

    // Bulk export selected as JSON via Export selected dropdown
    await user.click(
      screen.getByRole("button", { name: "Export selected records" })
    );
    await user.click(
      screen.getByRole("menuitem", { name: "Export selected (JSON)" })
    );
    await waitFor(() => {
      expect(exportSpy).toHaveBeenCalledWith(
        sampleZone.id,
        sampleZone.name,
        "json",
        ["rec-1", "rec-2"]
      );
    });

    // Open Bulk Delete confirmation dialog
    await user.click(
      screen.getByRole("button", { name: "Delete records (2)" })
    );
    const dialog = screen.getByRole("dialog", {
      name: "Delete 2 DNS records",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Delete 2 records" })
    );

    await waitFor(() => {
      expect(bulkDeleteSpy).toHaveBeenCalledWith(sampleZone.id, [
        "rec-1",
        "rec-2",
      ]);
    });
    expect(onCountChange).toHaveBeenCalledWith(sampleZone.id, -2);
  });

  it("previews and imports valid records from a BIND zone file", async () => {
    const user = userEvent.setup();
    const onCountChange = vi.fn();

    const previewResponse: BindImportResponse = {
      dry_run: true,
      zone_id: sampleZone.id,
      zone_name: sampleZone.name,
      total_parsed: 2,
      ready_count: 1,
      conflict_count: 1,
      invalid_count: 0,
      imported_count: 0,
      records: [
        {
          name: "api.example.com",
          record_type: "A",
          ttl: 300,
          values: ["203.0.113.20"],
          line_numbers: [3],
          status: "ready",
          reason: null,
        },
        {
          name: "example.com",
          record_type: "A",
          ttl: 300,
          values: ["203.0.113.10"],
          line_numbers: [2],
          status: "conflict",
          reason: "A record already exists.",
        },
      ],
      imported_records: [],
      errors: [],
      warnings: ["Line 1: Skipped unsupported record type SOA."],
    };

    const commitResponse: BindImportResponse = {
      ...previewResponse,
      dry_run: false,
      imported_count: 1,
      imported_records: [
        {
          id: "rec-3",
          hosted_zone_id: sampleZone.id,
          name: "api.example.com",
          record_type: "A",
          ttl: 300,
          values: ["203.0.113.20"],
          routing_policy: "simple",
          comment: "",
          created_at: "2026-01-02T00:00:00Z",
          updated_at: "2026-01-02T00:00:00Z",
        },
      ],
    };

    const importSpy = vi
      .spyOn(dnsRecordsApi, "importBindZone")
      .mockResolvedValueOnce(previewResponse)
      .mockResolvedValueOnce(commitResponse);

    render(
      <ToastProvider>
        <AuthProvider>
          <DnsRecordsSection
            zone={sampleZone}
            onRecordCountChange={onCountChange}
          />
        </AuthProvider>
      </ToastProvider>
    );

    await screen.findByText("www.example.com");

    // Trigger Import zone file via the shortcut event (also wired to HostedZoneDetailView's "Import zone file" button)
    window.dispatchEvent(new CustomEvent("route53:shortcut:import-bind"));
    const dialog = await screen.findByRole("dialog", { name: "Import zone file" });

    // Load sample BIND content and preview
    await user.click(within(dialog).getByRole("button", { name: "Load sample" }));
    await user.click(
      within(dialog).getByRole("button", { name: "Preview records" })
    );

    expect(await within(dialog).findByText("api.example.com")).toBeInTheDocument();
    expect(within(dialog).getByText("Ready to import: 1")).toBeInTheDocument();
    expect(within(dialog).getByText("Conflicts: 1")).toBeInTheDocument();

    // Commit valid records
    await user.click(
      within(dialog).getByRole("button", { name: "Import 1 valid record" })
    );

    await waitFor(() => {
      expect(importSpy).toHaveBeenCalledTimes(2);
    });
    expect(onCountChange).toHaveBeenCalledWith(sampleZone.id, 1);
  });
});

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function makePreviewResult(recordName: string): BindImportResponse {
  return {
    dry_run: true,
    zone_id: sampleZone.id,
    zone_name: sampleZone.name,
    total_parsed: 1,
    ready_count: 1,
    conflict_count: 0,
    invalid_count: 0,
    imported_count: 0,
    records: [
      {
        name: recordName,
        record_type: "A",
        ttl: 300,
        values: ["203.0.113.50"],
        line_numbers: [1],
        status: "ready",
        reason: null,
      },
    ],
    imported_records: [],
    errors: [],
    warnings: [],
  };
}

describe("BindImportModal snapshot & stale-preview regression guards", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects a stale preview response when content is edited during preview", async () => {
    const user = userEvent.setup();
    const deferred = createDeferred<BindImportResponse>();
    vi.spyOn(dnsRecordsApi, "importBindZone").mockReturnValueOnce(
      deferred.promise
    );

    render(
      <BindImportModal
        isOpen
        zoneId={sampleZone.id}
        zoneName={sampleZone.name}
        onClose={vi.fn()}
        onImported={vi.fn()}
      />
    );

    const textarea = screen.getByLabelText("Zone file contents");
    fireEvent.change(textarea, { target: { value: "old IN A 203.0.113.1" } });
    await user.click(screen.getByRole("button", { name: "Preview records" }));

    // Edit content while preview request is still in flight
    fireEvent.change(textarea, { target: { value: "new IN A 203.0.113.2" } });

    // Resolve stale preview response
    await act(async () => {
      deferred.resolve(makePreviewResult("old.example.com"));
      await deferred.promise;
    });

    expect(screen.queryByText("old.example.com")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Import records" })
    ).toBeDisabled();
  });

  it("rejects a stale preview response when Load sample is clicked during preview", async () => {
    const user = userEvent.setup();
    const deferred = createDeferred<BindImportResponse>();
    vi.spyOn(dnsRecordsApi, "importBindZone").mockReturnValueOnce(
      deferred.promise
    );

    render(
      <BindImportModal
        isOpen
        zoneId={sampleZone.id}
        zoneName={sampleZone.name}
        onClose={vi.fn()}
        onImported={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText("Zone file contents"), {
      target: { value: "manual IN A 203.0.113.9" },
    });
    await user.click(screen.getByRole("button", { name: "Preview records" }));

    // Click Load sample while preview is in flight
    await user.click(screen.getByRole("button", { name: "Load sample" }));

    await act(async () => {
      deferred.resolve(makePreviewResult("manual.example.com"));
      await deferred.promise;
    });

    expect(screen.queryByText("manual.example.com")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Import records" })
    ).toBeDisabled();
  });

  it("rejects a stale preview response when a different file is selected during preview", async () => {
    const user = userEvent.setup();
    const deferred = createDeferred<BindImportResponse>();
    vi.spyOn(dnsRecordsApi, "importBindZone").mockReturnValueOnce(
      deferred.promise
    );

    render(
      <BindImportModal
        isOpen
        zoneId={sampleZone.id}
        zoneName={sampleZone.name}
        onClose={vi.fn()}
        onImported={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText("Zone file contents"), {
      target: { value: "first IN A 203.0.113.11" },
    });
    await user.click(screen.getByRole("button", { name: "Preview records" }));

    // Select a different .zone file while preview is in flight
    const fileInput = screen.getByLabelText("Upload BIND zone file");
    const newFile = new File(["second IN A 203.0.113.12"], "second.zone", {
      type: "text/plain",
    });
    Object.defineProperty(newFile, "text", {
      value: () => Promise.resolve("second IN A 203.0.113.12"),
    });
    fireEvent.change(fileInput, { target: { files: [newFile] } });

    await waitFor(() => {
      expect(screen.getByLabelText("Zone file contents")).toHaveValue(
        "second IN A 203.0.113.12"
      );
    });

    await act(async () => {
      deferred.resolve(makePreviewResult("first.example.com"));
      await deferred.promise;
    });

    expect(screen.queryByText("first.example.com")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Import records" })
    ).toBeDisabled();
  });

  it("invalidates preview and prevents import when content or options change after preview", async () => {
    const user = userEvent.setup();
    const importSpy = vi
      .spyOn(dnsRecordsApi, "importBindZone")
      .mockResolvedValueOnce(makePreviewResult("ready.example.com"));

    render(
      <BindImportModal
        isOpen
        zoneId={sampleZone.id}
        zoneName={sampleZone.name}
        onClose={vi.fn()}
        onImported={vi.fn()}
      />
    );

    const textarea = screen.getByLabelText("Zone file contents");
    fireEvent.change(textarea, { target: { value: "ready IN A 203.0.113.50" } });
    await user.click(screen.getByRole("button", { name: "Preview records" }));

    expect(await screen.findByText("ready.example.com")).toBeInTheDocument();
    const importBtn = screen.getByRole("button", {
      name: "Import 1 valid record",
    });
    expect(importBtn).toBeEnabled();

    // Mutate content after preview -> preview invalidated & Import disabled
    fireEvent.change(textarea, {
      target: { value: "modified IN A 203.0.113.99" },
    });
    expect(screen.queryByText("ready.example.com")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Import records" })
    ).toBeDisabled();
    expect(importSpy).toHaveBeenCalledTimes(1);
  });
});
