import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api-client";
import { ToastProvider } from "@/components/ui";
import { AuthProvider, type AuthUser } from "@/features/auth";
import * as authApi from "@/features/auth/auth-api";
import {
  HostedZoneDetailView,
  type HostedZone,
} from "@/features/hosted-zones";
import * as zonesApi from "@/features/hosted-zones/hosted-zones-api";
import * as recordsApi from "./dns-records-api";
import {
  DnsRecordsSection,
  type DnsRecord,
  type PaginatedResponse,
} from "./index";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
  }),
  usePathname: () => "/hosted-zones/Z001",
}));

const sampleUser: AuthUser = {
  id: "user-1",
  email: "admin@route53.local",
  full_name: "Route 53 Admin",
  created_at: "2026-01-01T00:00:00Z",
};

const sampleZone: HostedZone = {
  id: "Z001",
  owner_id: "user-1",
  name: "example.com",
  zone_type: "public",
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

const aRecord: DnsRecord = {
  id: "rec-a",
  hosted_zone_id: "Z001",
  name: "api.example.com",
  record_type: "A",
  ttl: 300,
  values: ["203.0.113.10", "203.0.113.11"],
  routing_policy: "simple",
  comment: "API servers",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const mxRecord: DnsRecord = {
  id: "rec-mx",
  hosted_zone_id: "Z001",
  name: "example.com",
  record_type: "MX",
  ttl: 3600,
  values: ["10 mail.example.com"],
  routing_policy: "simple",
  comment: "Mail",
  created_at: "2026-01-02T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
};

function makePage(
  items: DnsRecord[],
  overrides: Partial<PaginatedResponse<DnsRecord>> = {}
): PaginatedResponse<DnsRecord> {
  return {
    items,
    total: items.length,
    page: 1,
    page_size: 20,
    total_pages: items.length > 0 ? 1 : 0,
    ...overrides,
  };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <ToastProvider>
      <AuthProvider>{ui}</AuthProvider>
    </ToastProvider>
  );
}

describe("DnsRecordsSection", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authApi, "getCurrentUser").mockResolvedValue(sampleUser);
  });

  it("renders DNS records table, supports search, record_type filter, and sorting", async () => {
    const user = userEvent.setup();
    const listSpy = vi
      .spyOn(recordsApi, "listDnsRecords")
      .mockResolvedValue(makePage([aRecord, mxRecord]));

    renderWithProviders(<DnsRecordsSection zone={sampleZone} />);

    expect(await screen.findByText("api.example.com")).toBeInTheDocument();
    expect(screen.getByText("203.0.113.10")).toBeInTheDocument();
    expect(screen.getByText("10 mail.example.com")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Record type"), "MX");
    await waitFor(() =>
      expect(listSpy).toHaveBeenLastCalledWith(
        "Z001",
        expect.objectContaining({ record_type: "MX", page: 1 })
      )
    );

    await user.click(screen.getByRole("button", { name: "TTL (seconds)" }));
    await waitFor(() =>
      expect(listSpy).toHaveBeenLastCalledWith(
        "Z001",
        expect.objectContaining({ sort_by: "ttl", sort_order: "asc", page: 1 })
      )
    );

    await user.type(screen.getByLabelText("Find records"), "mail");
    await waitFor(
      () =>
        expect(listSpy).toHaveBeenLastCalledWith(
          "Z001",
          expect.objectContaining({ search: "mail", page: 1 })
        ),
      { timeout: 1500 }
    );
  });

  it("ignores stale list responses resolving out of order", async () => {
    const user = userEvent.setup();
    const first = createDeferred<PaginatedResponse<DnsRecord>>();
    const second = createDeferred<PaginatedResponse<DnsRecord>>();

    vi.spyOn(recordsApi, "listDnsRecords")
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    renderWithProviders(<DnsRecordsSection zone={sampleZone} />);

    await user.selectOptions(screen.getByLabelText("Record type"), "MX");

    await act(async () => {
      second.resolve(makePage([mxRecord]));
      await second.promise;
    });

    expect(await screen.findByText("10 mail.example.com")).toBeInTheDocument();

    await act(async () => {
      first.resolve(makePage([aRecord]));
      await first.promise;
    });

    expect(screen.getByText("10 mail.example.com")).toBeInTheDocument();
    expect(screen.queryByText("203.0.113.10")).not.toBeInTheDocument();
  });

  it("creates structured SRV and CAA records and blocks CNAME at apex", async () => {
    const user = userEvent.setup();
    vi.spyOn(recordsApi, "listDnsRecords").mockResolvedValue(makePage([]));
    const createSpy = vi
      .spyOn(recordsApi, "createDnsRecord")
      .mockResolvedValueOnce({
        id: "rec-srv",
        hosted_zone_id: "Z001",
        name: "_sip._tcp.example.com",
        record_type: "SRV",
        ttl: 300,
        values: ["10 60 5060 sip.example.com"],
        routing_policy: "simple",
        comment: "",
        created_at: "2026-01-03T00:00:00Z",
        updated_at: "2026-01-03T00:00:00Z",
      })
      .mockResolvedValueOnce({
        id: "rec-caa",
        hosted_zone_id: "Z001",
        name: "example.com",
        record_type: "CAA",
        ttl: 300,
        values: ['0 issue "letsencrypt.org"'],
        routing_policy: "simple",
        comment: "",
        created_at: "2026-01-03T00:00:00Z",
        updated_at: "2026-01-03T00:00:00Z",
      });

    renderWithProviders(<DnsRecordsSection zone={sampleZone} />);
    await screen.findByText("No DNS records yet");

    await user.click(
      screen.getAllByRole("button", { name: "Create record" })[0]!
    );
    const dialog = screen.getByRole("dialog", { name: "Create DNS record" });

    // 1. CNAME at apex is rejected client-side and disables adding multiple values
    await user.selectOptions(within(dialog).getByLabelText(/Record type/i), "CNAME");
    expect(
      within(dialog).queryByRole("button", { name: "Add value" })
    ).not.toBeInTheDocument();
    await user.type(
      within(dialog).getByLabelText(/Target domain name/i),
      "target.example.net"
    );
    await user.click(within(dialog).getByRole("button", { name: "Create record" }));
    expect(
      within(dialog).getByText(
        "CNAME records are not allowed at the hosted zone apex."
      )
    ).toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();

    // 2. Switch to SRV -> structured inputs serialize to "<priority> <weight> <port> <target>"
    await user.selectOptions(within(dialog).getByLabelText(/Record type/i), "SRV");
    await user.type(within(dialog).getByLabelText(/Record name/i), "_sip._tcp");
    const portInput = within(dialog).getByLabelText("Port #1");
    await user.clear(portInput);
    await user.type(portInput, "5060");
    await user.type(within(dialog).getByLabelText("Target #1"), "sip.example.com");
    await user.click(within(dialog).getByRole("button", { name: "Create record" }));

    await waitFor(() =>
      expect(createSpy).toHaveBeenCalledWith("Z001", {
        name: "_sip._tcp.example.com",
        record_type: "SRV",
        ttl: 300,
        values: ["10 60 5060 sip.example.com"],
        routing_policy: "simple",
        comment: "",
      })
    );

    // 3. Create CAA record
    await user.click(
      screen.getAllByRole("button", { name: "Create record" })[0]!
    );
    const caaDialog = screen.getByRole("dialog", { name: "Create DNS record" });
    await user.selectOptions(
      within(caaDialog).getByLabelText(/Record type/i),
      "CAA"
    );
    await user.type(
      within(caaDialog).getByLabelText("CAA value #1"),
      "letsencrypt.org"
    );
    await user.click(
      within(caaDialog).getByRole("button", { name: "Create record" })
    );

    await waitFor(() =>
      expect(createSpy).toHaveBeenLastCalledWith("Z001", {
        name: "example.com",
        record_type: "CAA",
        ttl: 300,
        values: ['0 issue "letsencrypt.org"'],
        routing_policy: "simple",
        comment: "",
      })
    );
  });

  it("preserves user input when API returns 409 conflict and edits with partial PATCH", async () => {
    const user = userEvent.setup();
    vi.spyOn(recordsApi, "listDnsRecords").mockResolvedValue(makePage([aRecord]));
    vi.spyOn(recordsApi, "createDnsRecord").mockRejectedValueOnce(
      new ApiError(409, {
        code: "DNS_RECORD_CNAME_CONFLICT",
        message: "CNAME records cannot coexist with other record types at 'api.example.com'.",
      })
    );
    const updateSpy = vi
      .spyOn(recordsApi, "updateDnsRecord")
      .mockResolvedValue({ ...aRecord, ttl: 600 });

    renderWithProviders(<DnsRecordsSection zone={sampleZone} />);
    await screen.findByText("api.example.com");

    // Create conflict preserves input
    await user.click(screen.getByRole("button", { name: "Create record" }));
    const createDialog = screen.getByRole("dialog", {
      name: "Create DNS record",
    });
    await user.type(within(createDialog).getByLabelText(/Record name/i), "api");
    await user.selectOptions(
      within(createDialog).getByLabelText(/Record type/i),
      "CNAME"
    );
    await user.type(
      within(createDialog).getByLabelText(/Target domain name/i),
      "other.example.net"
    );
    await user.click(
      within(createDialog).getByRole("button", { name: "Create record" })
    );

    expect(
      await within(createDialog).findByText(
        "CNAME records cannot coexist with other record types at 'api.example.com'."
      )
    ).toBeInTheDocument();
    expect(within(createDialog).getByLabelText(/Record name/i)).toHaveValue(
      "api"
    );
    await user.click(within(createDialog).getByRole("button", { name: "Cancel" }));

    // Edit existing A record -> select row and click Edit record (or click record name)
    await user.click(
      screen.getByRole("checkbox", { name: "Select api.example.com A" })
    );
    await user.click(screen.getByRole("button", { name: "Edit record" }));
    const editDialog = screen.getByRole("dialog", { name: "Edit DNS record" });
    const ttlInput = within(editDialog).getByLabelText(/TTL \(seconds\)/i);
    await user.clear(ttlInput);
    await user.type(ttlInput, "600");
    await user.click(within(editDialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(updateSpy).toHaveBeenCalledWith("Z001", "rec-a", { ttl: 600 })
    );
  });

  it("deletes last record on page 2 and steps back to page 1", async () => {
    const user = userEvent.setup();
    const listSpy = vi
      .spyOn(recordsApi, "listDnsRecords")
      .mockResolvedValueOnce(
        makePage([aRecord], { total: 21, page: 1, page_size: 20, total_pages: 2 })
      )
      .mockResolvedValueOnce(
        makePage([mxRecord], { total: 21, page: 2, page_size: 20, total_pages: 2 })
      )
      .mockResolvedValueOnce(
        makePage([aRecord], { total: 20, page: 1, page_size: 20, total_pages: 1 })
      );
    const deleteSpy = vi
      .spyOn(recordsApi, "deleteDnsRecord")
      .mockResolvedValue(undefined);

    renderWithProviders(<DnsRecordsSection zone={sampleZone} />);
    await screen.findByText("api.example.com");

    await user.click(
      screen.getByRole("button", { name: "Next records page" })
    );
    await screen.findByText("10 mail.example.com");

    await user.click(
      screen.getByRole("checkbox", { name: "Select example.com MX" })
    );
    await user.click(screen.getByRole("button", { name: "Delete record" }));
    const dialog = screen.getByRole("dialog", { name: "Delete DNS record" });
    await user.click(
      within(dialog).getByRole("button", { name: "Delete record" })
    );

    await waitFor(() => expect(deleteSpy).toHaveBeenCalledWith("Z001", "rec-mx"));
    await waitFor(() =>
      expect(listSpy).toHaveBeenLastCalledWith(
        "Z001",
        expect.objectContaining({ page: 1 })
      )
    );
  });

  it("synchronizes HostedZoneDetailView record_count when creating and deleting records", async () => {
    const user = userEvent.setup();
    vi.spyOn(zonesApi, "getHostedZone").mockResolvedValue({
      ...sampleZone,
      record_count: 1,
    });
    vi.spyOn(recordsApi, "listDnsRecords").mockResolvedValue(makePage([aRecord]));
    vi.spyOn(recordsApi, "createDnsRecord").mockResolvedValue(mxRecord);
    vi.spyOn(recordsApi, "deleteDnsRecord").mockResolvedValue(undefined);

    renderWithProviders(<HostedZoneDetailView zoneId="Z001" />);

    expect(await screen.findByText("Records (1)")).toBeInTheDocument();

    // Create an MX record -> record_count increments to 2
    await user.click(
      within(screen.getByRole("region", { name: "Records" })).getByRole(
        "button",
        { name: "Create record" }
      )
    );
    const dialog = screen.getByRole("dialog", { name: "Create DNS record" });
    await user.selectOptions(within(dialog).getByLabelText(/Record type/i), "MX");
    await user.type(
      within(dialog).getByLabelText("Mail server #1"),
      "mail.example.com"
    );
    await user.click(within(dialog).getByRole("button", { name: "Create record" }));

    expect(await screen.findByText("Records (2)")).toBeInTheDocument();

    // Delete A record -> record_count decrements back to 1
    await user.click(
      screen.getByRole("checkbox", { name: "Select api.example.com A" })
    );
    await user.click(screen.getByRole("button", { name: "Delete record" }));
    const confirmDialog = screen.getByRole("dialog", {
      name: "Delete DNS record",
    });
    await user.click(
      within(confirmDialog).getByRole("button", { name: "Delete record" })
    );

    expect(await screen.findByText("Records (1)")).toBeInTheDocument();
  });

  it("supports row selection with contextual Edit/Delete, rows-per-page, Refresh, and copyable Hosted Zone ID", async () => {
    const user = userEvent.setup();
    vi.spyOn(zonesApi, "getHostedZone").mockResolvedValue(sampleZone);
    const listSpy = vi
      .spyOn(recordsApi, "listDnsRecords")
      .mockResolvedValue(makePage([aRecord, mxRecord]));

    renderWithProviders(<HostedZoneDetailView zoneId="Z001" />);
    expect(await screen.findByText("api.example.com")).toBeInTheDocument();

    // Copy Hosted zone ID button is accessible
    expect(
      screen.getByRole("button", { name: "Copy hosted zone ID Z001" })
    ).toBeInTheDocument();

    // Contextual Edit record / Delete record buttons start disabled
    const editToolbarBtn = screen.getByRole("button", { name: "Edit record" });
    const deleteToolbarBtn = screen.getByRole("button", {
      name: "Delete record",
    });
    expect(editToolbarBtn).toBeDisabled();
    expect(deleteToolbarBtn).toBeDisabled();

    // Select a record row via checkbox -> enables contextual buttons
    const checkboxA = screen.getByRole("checkbox", {
      name: "Select api.example.com A",
    });
    await user.click(checkboxA);
    expect(checkboxA).toBeChecked();
    expect(editToolbarBtn).toBeEnabled();
    expect(deleteToolbarBtn).toBeEnabled();

    // Contextual Edit record opens Edit DNS record modal for selected row
    await user.click(editToolbarBtn);
    const editDialog = screen.getByRole("dialog", { name: "Edit DNS record" });
    expect(within(editDialog).getByLabelText(/Record name/i)).toHaveValue(
      "api"
    );
    await user.click(within(editDialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Contextual Delete record opens Delete DNS record confirmation dialog
    await user.click(deleteToolbarBtn);
    const deleteDialog = screen.getByRole("dialog", {
      name: "Delete DNS record",
    });
    expect(deleteDialog).toHaveTextContent("api.example.com");
    await user.click(
      within(deleteDialog).getByRole("button", { name: "Cancel" })
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Rows per page selection updates page_size
    await user.selectOptions(screen.getByLabelText("Rows per page"), "50");
    await waitFor(() =>
      expect(listSpy).toHaveBeenLastCalledWith(
        "Z001",
        expect.objectContaining({ page_size: 50, page: 1 })
      )
    );

    // Refresh DNS records triggers fresh fetch
    const callsBeforeRefresh = listSpy.mock.calls.length;
    await user.click(
      screen.getByRole("button", { name: "Refresh DNS records" })
    );
    await waitFor(() =>
      expect(listSpy.mock.calls.length).toBeGreaterThan(callsBeforeRefresh)
    );
  });
});
