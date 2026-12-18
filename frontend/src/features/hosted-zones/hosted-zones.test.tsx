import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api-client";
import { ToastProvider } from "@/components/ui";
import { AuthProvider, type AuthUser } from "@/features/auth";
import * as authApi from "@/features/auth/auth-api";
import * as dnsRecordsApi from "@/features/dns-records/dns-records-api";
import * as zonesApi from "./hosted-zones-api";
import {
  HostedZoneDetailView,
  HostedZonesView,
  type HostedZone,
  type PaginatedResponse,
} from "./index";

const mockPush = vi.fn();
const mockReplace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
  }),
  usePathname: () => "/hosted-zones",
}));

const sampleUser: AuthUser = {
  id: "user-1",
  email: "admin@route53.local",
  full_name: "Route 53 Admin",
  created_at: "2026-01-01T00:00:00Z",
};

const zoneA: HostedZone = {
  id: "Z001",
  owner_id: "user-1",
  name: "example.com",
  zone_type: "public",
  comment: "Primary production zone",
  nameservers: [
    "ns-101.awsdns-12.com",
    "ns-612.awsdns-25.net",
    "ns-1123.awsdns-38.org",
    "ns-1634.awsdns-50.co.uk",
  ],
  record_count: 3,
  created_at: "2026-01-01T10:00:00Z",
  updated_at: "2026-01-02T10:00:00Z",
};

const zoneB: HostedZone = {
  id: "Z002",
  owner_id: "user-1",
  name: "corp.123",
  zone_type: "private",
  comment: "Internal VPC zone",
  nameservers: [
    "ns-201.awsdns-04.com",
    "ns-712.awsdns-17.net",
    "ns-1223.awsdns-29.org",
    "ns-1734.awsdns-41.co.uk",
  ],
  record_count: 0,
  created_at: "2026-01-03T10:00:00Z",
  updated_at: "2026-01-03T10:00:00Z",
};

function makePage(
  items: HostedZone[],
  overrides: Partial<PaginatedResponse<HostedZone>> = {}
): PaginatedResponse<HostedZone> {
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

describe("HostedZonesView", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockPush.mockReset();
    mockReplace.mockReset();
    vi.spyOn(authApi, "getCurrentUser").mockResolvedValue(sampleUser);
  });

  it("renders fetched hosted zones, zone type badges, record counts, and links to detail pages", async () => {
    vi.spyOn(zonesApi, "listHostedZones").mockResolvedValue(
      makePage([zoneA, zoneB])
    );

    renderWithProviders(<HostedZonesView />);

    expect(await screen.findByText("Hosted zones (2)")).toBeInTheDocument();
    const linkA = screen.getByRole("link", { name: "example.com" });
    expect(linkA).toHaveAttribute("href", "/hosted-zones/Z001");
    expect(screen.getByText("Z001")).toBeInTheDocument();
    expect(screen.getByText("corp.123")).toBeInTheDocument();
    expect(screen.getByText("Primary production zone")).toBeInTheDocument();
  });

  it("supports search, zone_type filter, and server-side sorting", async () => {
    const user = userEvent.setup();
    const listSpy = vi
      .spyOn(zonesApi, "listHostedZones")
      .mockResolvedValue(makePage([zoneA]));

    renderWithProviders(<HostedZonesView />);
    await screen.findByText("example.com");

    // Change zone type filter
    await user.selectOptions(screen.getByLabelText("Zone type"), "private");
    await waitFor(() =>
      expect(listSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ zone_type: "private", page: 1 })
      )
    );

    // Sort by Hosted zone name column (default is name asc, so clicking toggles to desc)
    await user.click(screen.getByRole("button", { name: "Hosted zone name" }));
    await waitFor(() =>
      expect(listSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort_by: "name", sort_order: "desc", page: 1 })
      )
    );

    // Search debounces and requests backend with search query
    await user.type(screen.getByLabelText("Find hosted zones"), "corp");
    await waitFor(
      () =>
        expect(listSpy).toHaveBeenLastCalledWith(
          expect.objectContaining({ search: "corp", page: 1 })
        ),
      { timeout: 1500 }
    );
  });

  it("ignores stale list responses that resolve out of order", async () => {
    const user = userEvent.setup();
    const firstReq = createDeferred<PaginatedResponse<HostedZone>>();
    const secondReq = createDeferred<PaginatedResponse<HostedZone>>();

    vi.spyOn(zonesApi, "listHostedZones")
      .mockReturnValueOnce(firstReq.promise)
      .mockReturnValueOnce(secondReq.promise);

    renderWithProviders(<HostedZonesView />);

    // Change filter before initial list resolves
    await user.selectOptions(screen.getByLabelText("Zone type"), "private");

    await act(async () => {
      secondReq.resolve(makePage([zoneB]));
      await secondReq.promise;
    });

    expect(await screen.findByText("corp.123")).toBeInTheDocument();

    // Older response resolves later and must NOT overwrite newer data
    await act(async () => {
      firstReq.resolve(makePage([zoneA]));
      await firstReq.promise;
    });

    expect(screen.getByText("corp.123")).toBeInTheDocument();
    expect(screen.queryByText("example.com")).not.toBeInTheDocument();
  });

  it("creates a hosted zone and preserves input when API returns 409 conflict", async () => {
    const user = userEvent.setup();
    vi.spyOn(zonesApi, "listHostedZones").mockResolvedValue(makePage([zoneA]));
    const createSpy = vi
      .spyOn(zonesApi, "createHostedZone")
      .mockRejectedValueOnce(
        new ApiError(409, {
          code: "HOSTED_ZONE_ALREADY_EXISTS",
          message: "A hosted zone with this domain name already exists.",
        })
      )
      .mockResolvedValueOnce(zoneB);

    renderWithProviders(<HostedZonesView />);
    await screen.findByText("example.com");

    await user.click(
      screen.getByRole("button", { name: "Create hosted zone" })
    );
    const dialog = screen.getByRole("dialog", { name: "Create hosted zone" });

    await user.type(within(dialog).getByLabelText(/Domain name/i), "Corp.123.");
    await user.selectOptions(within(dialog).getByLabelText(/Zone type/i), "private");
    await user.type(
      within(dialog).getByLabelText(/Description \/ Comment/i),
      "Internal VPC zone"
    );

    await user.click(
      within(dialog).getByRole("button", { name: "Create hosted zone" })
    );

    // 409 conflict error shown inline, modal remains open with user input preserved
    expect(
      await within(dialog).findByText(
        "A hosted zone with this domain name already exists."
      )
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Domain name/i)).toHaveValue(
      "Corp.123."
    );

    // Retry succeeds and closes modal
    await user.click(
      within(dialog).getByRole("button", { name: "Create hosted zone" })
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    );
    expect(createSpy).toHaveBeenLastCalledWith({
      name: "corp.123",
      zone_type: "private",
      comment: "Internal VPC zone",
    });
    expect(await screen.findByText("Hosted zone created")).toBeInTheDocument();
  });

  it("edits a hosted zone with immutable domain name and omits name from PATCH body", async () => {
    const user = userEvent.setup();
    vi.spyOn(zonesApi, "listHostedZones").mockResolvedValue(makePage([zoneA]));
    const updateSpy = vi
      .spyOn(zonesApi, "updateHostedZone")
      .mockResolvedValue({ ...zoneA, comment: "Updated desc" });

    renderWithProviders(<HostedZonesView />);
    await screen.findByText("example.com");

    await user.click(
      screen.getByRole("checkbox", { name: "Select example.com" })
    );
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog", { name: "Edit hosted zone" });

    const domainInput = within(dialog).getByLabelText(/Domain name/i);
    expect(domainInput).toBeDisabled();
    expect(domainInput).toHaveValue("example.com");

    const saveBtn = within(dialog).getByRole("button", { name: "Save changes" });
    expect(saveBtn).toBeDisabled();

    const commentBox = within(dialog).getByLabelText(/Description \/ Comment/i);
    await user.clear(commentBox);
    await user.type(commentBox, "Updated desc");

    expect(saveBtn).toBeEnabled();
    await user.click(saveBtn);

    await waitFor(() =>
      expect(updateSpy).toHaveBeenCalledWith("Z001", {
        comment: "Updated desc",
      })
    );
    expect(await screen.findByText("Hosted zone updated")).toBeInTheDocument();
  });

  it("deletes the last item on page 2 with warning and steps back to page 1", async () => {
    const user = userEvent.setup();
    const listSpy = vi
      .spyOn(zonesApi, "listHostedZones")
      .mockResolvedValueOnce(
        makePage([zoneA], { total: 21, page: 1, page_size: 20, total_pages: 2 })
      )
      .mockResolvedValueOnce(
        makePage([zoneB], { total: 21, page: 2, page_size: 20, total_pages: 2 })
      )
      .mockResolvedValueOnce(
        makePage([zoneA], { total: 20, page: 1, page_size: 20, total_pages: 1 })
      );

    const deleteSpy = vi
      .spyOn(zonesApi, "deleteHostedZone")
      .mockResolvedValue(undefined);

    renderWithProviders(<HostedZonesView />);
    await screen.findByText("example.com");

    await user.click(screen.getByRole("button", { name: "Next page" }));
    await screen.findByText("corp.123");

    await user.click(
      screen.getByRole("checkbox", { name: "Select corp.123" })
    );
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = screen.getByRole("dialog", { name: "Delete hosted zone" });
    expect(dialog).toHaveTextContent(
      "All associated DNS records (0 records) in this hosted zone will also be permanently deleted."
    );

    await user.click(
      within(dialog).getByRole("button", { name: "Delete hosted zone" })
    );

    await waitFor(() => expect(deleteSpy).toHaveBeenCalledWith("Z002"));
    await waitFor(() =>
      expect(listSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1 })
      )
    );
  });

  it("renders error state with retry when initial load fails", async () => {
    const user = userEvent.setup();
    const listSpy = vi
      .spyOn(zonesApi, "listHostedZones")
      .mockRejectedValueOnce(new Error("Network down"))
      .mockResolvedValueOnce(makePage([zoneA]));

    renderWithProviders(<HostedZonesView />);

    expect(
      await screen.findByText("Could not load hosted zones")
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("example.com")).toBeInTheDocument();
    expect(listSpy).toHaveBeenCalledTimes(2);
  });

  it("supports bidirectional sorting, row selection with contextual Edit/Delete, rows-per-page, Refresh, and empty states", async () => {
    const user = userEvent.setup();
    const listSpy = vi
      .spyOn(zonesApi, "listHostedZones")
      .mockResolvedValue(makePage([zoneA, zoneB]));

    renderWithProviders(<HostedZonesView />);
    await screen.findByText("example.com");

    // Contextual Edit / Delete toolbar buttons start disabled
    const toolbarEditBtn = screen.getByRole("button", { name: "Edit" });
    const toolbarDeleteBtn = screen.getByRole("button", { name: "Delete" });
    expect(toolbarEditBtn).toBeDisabled();
    expect(toolbarDeleteBtn).toBeDisabled();

    // Select a row via radio button -> enables contextual toolbar Edit and Delete
    const radioA = screen.getByRole("checkbox", { name: "Select example.com" });
    await user.click(radioA);
    expect(radioA).toBeChecked();
    expect(toolbarEditBtn).toBeEnabled();
    expect(toolbarDeleteBtn).toBeEnabled();

    // Contextual Edit opens edit modal prefilled with selected zone
    await user.click(toolbarEditBtn);
    const editDialog = screen.getByRole("dialog", { name: "Edit hosted zone" });
    expect(within(editDialog).getByLabelText(/Domain name/i)).toHaveValue(
      "example.com"
    );
    await user.click(within(editDialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Contextual Delete opens delete confirmation dialog for selected zone
    await user.click(toolbarDeleteBtn);
    const deleteDialog = screen.getByRole("dialog", {
      name: "Delete hosted zone",
    });
    expect(deleteDialog).toHaveTextContent("example.com");
    expect(deleteDialog).toHaveTextContent("3 records");
    await user.click(
      within(deleteDialog).getByRole("button", { name: "Cancel" })
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Bidirectional sorting: default is name asc; clicking toggles desc then back to asc
    await user.click(screen.getByRole("button", { name: "Hosted zone name" }));
    await waitFor(() =>
      expect(listSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort_by: "name", sort_order: "desc", page: 1 })
      )
    );
    const domainSortDesc = await screen.findByRole("button", {
      name: "Hosted zone name",
    });
    expect(domainSortDesc.closest("th")).toHaveAttribute(
      "aria-sort",
      "descending"
    );

    await user.click(domainSortDesc);
    await waitFor(() =>
      expect(listSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sort_by: "name",
          sort_order: "asc",
          page: 1,
        })
      )
    );
    const domainSortAsc = await screen.findByRole("button", {
      name: "Hosted zone name",
    });
    expect(domainSortAsc.closest("th")).toHaveAttribute(
      "aria-sort",
      "ascending"
    );

    // Rows per page selection triggers API with updated page_size
    await user.selectOptions(screen.getByLabelText("Rows per page"), "50");
    await waitFor(() =>
      expect(listSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ page_size: 50, page: 1 })
      )
    );

    // Refresh button triggers a fresh backend request and renders empty state when 0 zones returned
    listSpy.mockResolvedValueOnce(makePage([], { total: 0, total_pages: 0 }));
    await user.click(
      screen.getByRole("button", { name: "Refresh hosted zones" })
    );
    expect(await screen.findByText("No hosted zones yet")).toBeInTheDocument();
  });

  it("exports selected hosted zone as JSON and BIND via the Export dropdown", async () => {
    const user = userEvent.setup();
    vi.spyOn(zonesApi, "listHostedZones").mockResolvedValue(
      makePage([zoneA, zoneB])
    );
    const exportSpy = vi
      .spyOn(dnsRecordsApi, "exportHostedZone")
      .mockResolvedValueOnce("example.com.json")
      .mockResolvedValueOnce("example.com.zone");

    renderWithProviders(<HostedZonesView />);
    await screen.findByText("example.com");

    const exportTrigger = screen.getByRole("button", {
      name: "Export selected hosted zone",
    });
    expect(exportTrigger).toBeDisabled();

    await user.click(screen.getByRole("checkbox", { name: "Select example.com" }));
    expect(exportTrigger).toBeEnabled();

    await user.click(exportTrigger);
    await user.click(
      screen.getByRole("menuitem", { name: "Export as JSON (.json)" })
    );
    await waitFor(() =>
      expect(exportSpy).toHaveBeenCalledWith("Z001", "example.com", "json")
    );
    expect(await screen.findByText("Hosted zone exported")).toBeInTheDocument();

    await user.click(exportTrigger);
    await user.click(
      screen.getByRole("menuitem", { name: "Export as BIND (.zone)" })
    );
    await waitFor(() =>
      expect(exportSpy).toHaveBeenCalledWith("Z001", "example.com", "bind")
    );
  });

  it("navigates with pagination page numbers and updates columns/density via Table Preferences", async () => {
    const user = userEvent.setup();
    window.localStorage.removeItem("route53_table_prefs_hosted_zones");
    const listSpy = vi
      .spyOn(zonesApi, "listHostedZones")
      .mockResolvedValueOnce(
        makePage([zoneA], { total: 40, page: 1, page_size: 20, total_pages: 2 })
      )
      .mockResolvedValueOnce(
        makePage([zoneB], { total: 40, page: 2, page_size: 20, total_pages: 2 })
      )
      .mockResolvedValueOnce(
        makePage([zoneA], { total: 40, page: 1, page_size: 10, total_pages: 4 })
      );

    renderWithProviders(<HostedZonesView />);
    await screen.findByText("example.com");

    // Click page number 2
    await user.click(screen.getByRole("button", { name: "Page 2" }));
    await waitFor(() =>
      expect(listSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2, page_size: 20 })
      )
    );
    expect(await screen.findByText("corp.123")).toBeInTheDocument();

    // Open table preferences, hide Description, switch to Compact & 10 rows
    await user.click(
      screen.getByRole("button", { name: "Hosted zones table preferences" })
    );
    const prefsDialog = screen.getByRole("dialog", { name: "Preferences" });
    await user.click(within(prefsDialog).getByLabelText("10 hosted zones"));
    await user.click(within(prefsDialog).getByLabelText("Compact"));
    await user.click(within(prefsDialog).getByLabelText("Description"));
    await user.click(within(prefsDialog).getByRole("button", { name: "Confirm" }));

    await waitFor(() =>
      expect(listSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1, page_size: 10 })
      )
    );
    expect(
      screen.queryByRole("columnheader", { name: "Description" })
    ).not.toBeInTheDocument();
  });
});

describe("HostedZoneDetailView", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockPush.mockReset();
    mockReplace.mockReset();
    vi.spyOn(authApi, "getCurrentUser").mockResolvedValue(sampleUser);
  });

  it("displays zone details, allows editing, and redirects to /hosted-zones after delete", async () => {
    const user = userEvent.setup();
    vi.spyOn(zonesApi, "getHostedZone").mockResolvedValue(zoneA);
    const deleteSpy = vi
      .spyOn(zonesApi, "deleteHostedZone")
      .mockResolvedValue(undefined);

    renderWithProviders(<HostedZoneDetailView zoneId="Z001" />);

    expect(
      await screen.findByRole("heading", { name: "example.com" })
    ).toBeInTheDocument();
    expect(screen.getByText("Z001")).toBeInTheDocument();
    expect(screen.getByText("Records (3)")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete hosted zone" }));
    const dialog = screen.getByRole("dialog", { name: "Delete hosted zone" });
    expect(dialog).toHaveTextContent("3 records");

    await user.click(
      within(dialog).getByRole("button", { name: "Delete hosted zone" })
    );

    await waitFor(() => expect(deleteSpy).toHaveBeenCalledWith("Z001"));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/hosted-zones"));
  });

  it("renders a not-found state when API returns 404", async () => {
    vi.spyOn(zonesApi, "getHostedZone").mockRejectedValue(
      new ApiError(404, {
        code: "HOSTED_ZONE_NOT_FOUND",
        message: "Hosted zone not found.",
      })
    );

    renderWithProviders(<HostedZoneDetailView zoneId="Z999" />);

    expect(
      await screen.findByRole("heading", { name: "Hosted zone not found" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Hosted Zones" })
    ).toHaveAttribute("href", "/hosted-zones");
  });

  it("hides previous zone details/actions while switching zoneId and ignores stale responses", async () => {
    const z1Deferred = createDeferred<HostedZone>();
    const z2Deferred = createDeferred<HostedZone>();
    const z1RefreshDeferred = createDeferred<HostedZone>();

    vi.spyOn(zonesApi, "getHostedZone")
      .mockReturnValueOnce(z1Deferred.promise)
      .mockReturnValueOnce(z1RefreshDeferred.promise)
      .mockReturnValueOnce(z2Deferred.promise);

    const user = userEvent.setup();
    const { rerender } = renderWithProviders(
      <HostedZoneDetailView zoneId="Z001" />
    );

    await act(async () => {
      z1Deferred.resolve(zoneA);
      await z1Deferred.promise;
    });

    expect(
      await screen.findByRole("heading", { name: "example.com" })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit hosted zone" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Delete hosted zone" })).toBeVisible();

    // Start a refresh for Z001 that will resolve AFTER switching to Z002
    await user.click(
      screen.getByRole("button", { name: "Refresh hosted zone" })
    );

    // Rerender same component instance with zoneId="Z002" without unmounting
    rerender(
      <ToastProvider>
        <AuthProvider>
          <HostedZoneDetailView zoneId="Z002" />
        </AuthProvider>
      </ToastProvider>
    );

    // Before Z002 resolves, Z001 details and actions MUST NOT be visible
    expect(
      screen.getByText("Loading hosted zone details...")
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "example.com" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Edit hosted zone" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Delete hosted zone" })
    ).not.toBeInTheDocument();

    // Resolve Z002 -> only Z002 details and actions appear
    await act(async () => {
      z2Deferred.resolve(zoneB);
      await z2Deferred.promise;
    });

    expect(
      await screen.findByRole("heading", { name: "corp.123" })
    ).toBeInTheDocument();
    expect(screen.getByText("Z002")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit hosted zone" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Delete hosted zone" })).toBeVisible();

    // Stale Z001 refresh resolves later -> MUST NOT overwrite Z002 details
    await act(async () => {
      z1RefreshDeferred.resolve(zoneA);
      await z1RefreshDeferred.promise;
    });

    expect(
      screen.getByRole("heading", { name: "corp.123" })
    ).toBeInTheDocument();
    expect(screen.getByText("Z002")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "example.com" })
    ).not.toBeInTheDocument();
  });

  it("updates zone metadata normally when edit succeeds on the same route", async () => {
    const user = userEvent.setup();
    vi.spyOn(zonesApi, "getHostedZone").mockResolvedValue(zoneA);
    const updateSpy = vi.spyOn(zonesApi, "updateHostedZone").mockResolvedValue({
      ...zoneA,
      comment: "Updated production comment",
    });

    renderWithProviders(<HostedZoneDetailView zoneId="Z001" />);

    expect(
      await screen.findByRole("heading", { name: "example.com" })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Edit hosted zone" }));
    const dialog = screen.getByRole("dialog", { name: "Edit hosted zone" });
    const commentBox = within(dialog).getByLabelText(/Description \/ Comment/i);
    await user.clear(commentBox);
    await user.type(commentBox, "Updated production comment");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(updateSpy).toHaveBeenCalledWith("Z001", {
        comment: "Updated production comment",
      })
    );
    expect(
      await screen.findByText("Updated production comment")
    ).toBeInTheDocument();
    expect(await screen.findByText("Hosted zone updated")).toBeInTheDocument();
  });

  it("Test A: ignores a stale Z1 edit response that resolves after navigating to Z2", async () => {
    const user = userEvent.setup();
    const z1Deferred = createDeferred<HostedZone>();
    const z2Deferred = createDeferred<HostedZone>();
    const z1EditDeferred = createDeferred<HostedZone>();

    vi.spyOn(zonesApi, "getHostedZone")
      .mockReturnValueOnce(z1Deferred.promise)
      .mockReturnValueOnce(z2Deferred.promise);
    vi.spyOn(zonesApi, "updateHostedZone").mockReturnValueOnce(
      z1EditDeferred.promise
    );

    const { rerender } = renderWithProviders(
      <HostedZoneDetailView zoneId="Z001" />
    );

    await act(async () => {
      z1Deferred.resolve(zoneA);
      await z1Deferred.promise;
    });
    expect(
      await screen.findByRole("heading", { name: "example.com" })
    ).toBeInTheDocument();

    // Start editing Z1 and submit while keeping PATCH pending
    await user.click(screen.getByRole("button", { name: "Edit hosted zone" }));
    const dialog = screen.getByRole("dialog", { name: "Edit hosted zone" });
    const commentBox = within(dialog).getByLabelText(/Description \/ Comment/i);
    await user.clear(commentBox);
    await user.type(commentBox, "Late Z1 update");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    // Navigate to Z2 by rerendering the same component instance
    rerender(
      <ToastProvider>
        <AuthProvider>
          <HostedZoneDetailView zoneId="Z002" />
        </AuthProvider>
      </ToastProvider>
    );

    // Resolve Z2's detail request
    await act(async () => {
      z2Deferred.resolve(zoneB);
      await z2Deferred.promise;
    });

    expect(
      await screen.findByRole("heading", { name: "corp.123" })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit hosted zone" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Delete hosted zone" })).toBeVisible();

    // Now resolve the stale Z1 edit request
    await act(async () => {
      z1EditDeferred.resolve({ ...zoneA, comment: "Late Z1 update" });
      await z1EditDeferred.promise;
    });

    // Z2 remains visible, not stuck in loading, no Z1 details, no stale toast
    expect(
      screen.getByRole("heading", { name: "corp.123" })
    ).toBeInTheDocument();
    expect(screen.getByText("Z002")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit hosted zone" })).toBeVisible();
    expect(
      screen.queryByText("Loading hosted zone details...")
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "example.com" })
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Late Z1 update")).not.toBeInTheDocument();
    expect(screen.queryByText("Hosted zone updated")).not.toBeInTheDocument();
  });

  it("Test B: ignores a stale Z1 delete response that resolves after navigating to Z2", async () => {
    const user = userEvent.setup();
    const z1Deferred = createDeferred<HostedZone>();
    const z2Deferred = createDeferred<HostedZone>();
    const z1DeleteDeferred = createDeferred<void>();

    vi.spyOn(zonesApi, "getHostedZone")
      .mockReturnValueOnce(z1Deferred.promise)
      .mockReturnValueOnce(z2Deferred.promise);
    vi.spyOn(zonesApi, "deleteHostedZone").mockReturnValueOnce(
      z1DeleteDeferred.promise
    );

    const { rerender } = renderWithProviders(
      <HostedZoneDetailView zoneId="Z001" />
    );

    await act(async () => {
      z1Deferred.resolve(zoneA);
      await z1Deferred.promise;
    });
    expect(
      await screen.findByRole("heading", { name: "example.com" })
    ).toBeInTheDocument();

    // Start deleting Z1 and keep DELETE pending
    await user.click(screen.getByRole("button", { name: "Delete hosted zone" }));
    const dialog = screen.getByRole("dialog", { name: "Delete hosted zone" });
    await user.click(
      within(dialog).getByRole("button", { name: "Delete hosted zone" })
    );

    // Navigate to Z2
    rerender(
      <ToastProvider>
        <AuthProvider>
          <HostedZoneDetailView zoneId="Z002" />
        </AuthProvider>
      </ToastProvider>
    );

    // Resolve Z2's detail request
    await act(async () => {
      z2Deferred.resolve(zoneB);
      await z2Deferred.promise;
    });

    expect(
      await screen.findByRole("heading", { name: "corp.123" })
    ).toBeInTheDocument();

    // Resolve stale Z1 delete request
    await act(async () => {
      z1DeleteDeferred.resolve(undefined);
      await z1DeleteDeferred.promise;
    });

    // Must remain on Z2 with no stale navigation or toast
    expect(mockPush).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", { name: "corp.123" })
    ).toBeInTheDocument();
    expect(screen.getByText("Z002")).toBeInTheDocument();
    expect(screen.queryByText("Hosted zone deleted")).not.toBeInTheDocument();
  });

  it("displays assigned authoritative Hosted zone name servers with individual copy buttons and no edit controls", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    vi.spyOn(zonesApi, "getHostedZone").mockResolvedValue(zoneA);

    renderWithProviders(<HostedZoneDetailView zoneId="Z001" />);

    expect(
      await screen.findByRole("heading", { name: "example.com" })
    ).toBeInTheDocument();

    const nsHeading = screen.getByRole("heading", {
      name: "Hosted zone name servers",
    });
    expect(nsHeading).toBeInTheDocument();

    const nsSection = nsHeading.closest("div[aria-label='Hosted zone name servers']");
    expect(nsSection).not.toBeNull();
    const nsScope = within(nsSection as HTMLElement);

    expect(
      nsScope.getByText(/read-only; separate from editable NS records below/i)
    ).toBeInTheDocument();

    for (const ns of zoneA.nameservers) {
      expect(nsScope.getByText(ns)).toBeInTheDocument();
      const copyBtn = nsScope.getByRole("button", {
        name: `Copy name server ${ns}`,
      });
      await user.click(copyBtn);
      expect(writeText).toHaveBeenCalledWith(ns);
    }

    expect(writeText).toHaveBeenCalledTimes(4);
    expect(
      nsScope.queryByRole("button", { name: /edit|add|delete/i })
    ).not.toBeInTheDocument();
  });
});
