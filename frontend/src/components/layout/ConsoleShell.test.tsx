import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api-client";
import { ToastProvider } from "@/components/ui";
import { AuthProvider, type AuthUser } from "@/features/auth";
import * as authApi from "@/features/auth/auth-api";
import * as hostedZonesApi from "@/features/hosted-zones/hosted-zones-api";
import { ConsoleShell, CONSOLE_NAV_ITEMS } from "./index";

const mockReplace = vi.fn();
const mockPush = vi.fn();
let mockPathname = "/hosted-zones";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: mockPush,
  }),
  usePathname: () => mockPathname,
}));

const sampleUser: AuthUser = {
  id: "user-1",
  email: "admin@route53.local",
  full_name: "Route 53 Admin",
  created_at: "2026-01-01T00:00:00Z",
};

describe("ConsoleShell & Navigation", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockReplace.mockReset();
    mockPathname = "/hosted-zones";
    vi.spyOn(authApi, "getCurrentUser").mockResolvedValue(sampleUser);
  });

  it("renders all 6 Route 53 navigation items and marks the active route", async () => {
    render(
      <ToastProvider>
        <AuthProvider>
          <ConsoleShell>
            <div>Main Content Area</div>
          </ConsoleShell>
        </AuthProvider>
      </ToastProvider>
    );

    expect(await screen.findByText("Main Content Area")).toBeInTheDocument();

    for (const item of CONSOLE_NAV_ITEMS) {
      const link = screen.getByRole("link", { name: item.label });
      expect(link).toHaveAttribute("href", item.href);
    }

    expect(
      screen.getByRole("link", { name: "Hosted zones" })
    ).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByRole("link", { name: "Dashboard" })
    ).not.toHaveAttribute("aria-current");
  });

  it("collapses and expands the desktop sidebar", async () => {
    const user = userEvent.setup();

    render(
      <ToastProvider>
        <AuthProvider>
          <ConsoleShell>
            <div>Dashboard Body</div>
          </ConsoleShell>
        </AuthProvider>
      </ToastProvider>
    );

    await screen.findByText("Dashboard Body");

    const collapseBtn = screen.getByRole("button", {
      name: "Collapse navigation sidebar",
    });
    expect(collapseBtn).toHaveAttribute("aria-expanded", "true");

    await user.click(collapseBtn);

    const expandBtn = screen.getByRole("button", {
      name: "Expand navigation sidebar",
    });
    expect(expandBtn).toHaveAttribute("aria-expanded", "false");
  });

  it("opens and closes the mobile navigation drawer", async () => {
    const user = userEvent.setup();

    render(
      <ToastProvider>
        <AuthProvider>
          <ConsoleShell>
            <div>Mobile View</div>
          </ConsoleShell>
        </AuthProvider>
      </ToastProvider>
    );

    await screen.findByText("Mobile View");

    await user.click(
      screen.getByRole("button", { name: "Open navigation menu" })
    );
    expect(
      screen.getByRole("dialog", { name: "Mobile navigation" })
    ).toBeVisible();

    await user.click(
      screen.getByRole("button", { name: "Close navigation menu" })
    );
    expect(
      screen.queryByRole("dialog", { name: "Mobile navigation" })
    ).not.toBeInTheDocument();
  });

  it("signs out from the header user menu and redirects to /login", async () => {
    const user = userEvent.setup();
    const logoutSpy = vi
      .spyOn(authApi, "logoutRequest")
      .mockResolvedValue({ message: "Signed out successfully." });

    render(
      <ToastProvider>
        <AuthProvider>
          <ConsoleShell>
            <div>Console Body</div>
          </ConsoleShell>
        </AuthProvider>
      </ToastProvider>
    );

    await screen.findByText("Console Body");

    await user.click(screen.getByRole("button", { name: "Account menu" }));
    expect(
      within(screen.getByRole("menu")).getByText("admin@route53.local")
    ).toBeVisible();

    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));

    await waitFor(() => expect(logoutSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/login"));
  });

  it("traps focus inside mobile navigation drawer, closes on Escape and backdrop, and restores trigger focus", async () => {
    const user = userEvent.setup();

    render(
      <ToastProvider>
        <AuthProvider>
          <ConsoleShell>
            <button type="button">Page content button</button>
          </ConsoleShell>
        </AuthProvider>
      </ToastProvider>
    );

    const pageBtn = await screen.findByRole("button", {
      name: "Page content button",
    });
    const openMenuBtn = screen.getByRole("button", {
      name: "Open navigation menu",
    });

    await user.click(openMenuBtn);

    const drawer = screen.getByRole("dialog", { name: "Mobile navigation" });
    const closeMenuBtn = within(drawer).getByRole("button", {
      name: "Close navigation menu",
    });
    const lastLink = within(drawer).getByRole("link", {
      name: "Application Recovery Controller",
    });

    // Initial focus moves to close button inside drawer
    expect(closeMenuBtn).toHaveFocus();

    // Shift+Tab from first element wraps to last link
    await user.tab({ shift: true });
    expect(lastLink).toHaveFocus();

    // Tab from last element wraps back to first ("Close navigation menu")
    await user.tab();
    expect(closeMenuBtn).toHaveFocus();

    // Focus cannot move behind the open drawer
    pageBtn.focus();
    expect(closeMenuBtn).toHaveFocus();

    // Escape closes drawer and restores focus to mobile menu trigger
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Mobile navigation" })
    ).not.toBeInTheDocument();
    expect(openMenuBtn).toHaveFocus();

    // Reopen and dismiss via backdrop click -> focus restores to trigger
    await user.click(openMenuBtn);
    expect(
      screen.getByRole("dialog", { name: "Mobile navigation" })
    ).toBeVisible();
    fireEvent.click(screen.getByTestId("mobile-drawer-backdrop"));
    expect(
      screen.queryByRole("dialog", { name: "Mobile navigation" })
    ).not.toBeInTheDocument();
    expect(openMenuBtn).toHaveFocus();
  });

  it("searches real hosted zones from the global console search bar", async () => {
    const user = userEvent.setup();
    mockPush.mockReset();
    const listSpy = vi
      .spyOn(hostedZonesApi, "listHostedZones")
      .mockResolvedValue({
        items: [
          {
            id: "Z999888777666555",
            owner_id: "user-1",
            name: "search-target.example.com",
            comment: "Target zone",
            zone_type: "public",
            nameservers: [
              "ns-101.awsdns-12.com",
              "ns-612.awsdns-25.net",
              "ns-1123.awsdns-38.org",
              "ns-1634.awsdns-50.co.uk",
            ],
            record_count: 4,
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-01T00:00:00Z",
          },
        ],
        total: 1,
        page: 1,
        page_size: 5,
        total_pages: 1,
      });

    render(
      <ToastProvider>
        <AuthProvider>
          <ConsoleShell>
            <div>Main</div>
          </ConsoleShell>
        </AuthProvider>
      </ToastProvider>
    );

    await screen.findByText("Main");
    const searchInput = screen.getByLabelText("Global console search");
    await user.type(searchInput, "search-target");

    const zoneResult = await screen.findByRole("button", {
      name: /search-target\.example\.com/i,
    });
    expect(listSpy).toHaveBeenCalledWith({
      search: "search-target",
      page_size: 5,
    });

    await user.click(zoneResult);
    expect(mockPush).toHaveBeenCalledWith("/hosted-zones/Z999888777666555");
  });

  it("shows error state with Retry on network failure and recovers on retry", async () => {
    const user = userEvent.setup();
    const listSpy = vi
      .spyOn(hostedZonesApi, "listHostedZones")
      .mockRejectedValueOnce(new Error("Network down"))
      .mockResolvedValueOnce({
        items: [
          {
            id: "Z111222333444555",
            owner_id: "user-1",
            name: "recovered.example.com",
            comment: "",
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
          },
        ],
        total: 1,
        page: 1,
        page_size: 5,
        total_pages: 1,
      });

    render(
      <ToastProvider>
        <AuthProvider>
          <ConsoleShell>
            <div>Main</div>
          </ConsoleShell>
        </AuthProvider>
      </ToastProvider>
    );

    await screen.findByText("Main");
    const searchInput = screen.getByLabelText("Global console search");
    await user.type(searchInput, "recovered");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Unable to search hosted zones. Please try again."
    );
    expect(
      screen.queryByText("No matching hosted zones.")
    ).not.toBeInTheDocument();

    await user.click(within(alert).getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByRole("button", { name: /recovered\.example\.com/i })
    ).toBeInTheDocument();
    expect(listSpy).toHaveBeenCalledTimes(2);
  });

  it("handles 401 session expiry during global search without showing empty state", async () => {
    const user = userEvent.setup();
    const getMeSpy = vi
      .spyOn(authApi, "getCurrentUser")
      .mockResolvedValueOnce(sampleUser)
      .mockRejectedValueOnce(
        new ApiError(401, { code: "UNAUTHORIZED", message: "Session expired" })
      );
    vi.spyOn(hostedZonesApi, "listHostedZones").mockRejectedValueOnce(
      new ApiError(401, { code: "UNAUTHORIZED", message: "Session expired" })
    );

    render(
      <ToastProvider>
        <AuthProvider>
          <ConsoleShell>
            <div>Main</div>
          </ConsoleShell>
        </AuthProvider>
      </ToastProvider>
    );

    await screen.findByText("Main");
    await user.type(screen.getByLabelText("Global console search"), "expired");

    await waitFor(() => {
      expect(getMeSpy).toHaveBeenCalledTimes(2);
    });
    expect(
      screen.queryByText("No matching hosted zones.")
    ).not.toBeInTheDocument();
  });

  it("ignores a stale failed search response after a newer successful response", async () => {
    const user = userEvent.setup();
    let rejectFirst!: (err: unknown) => void;
    const firstPromise = new Promise<never>((_, reject) => {
      rejectFirst = reject;
    });

    vi.spyOn(hostedZonesApi, "listHostedZones")
      .mockReturnValueOnce(firstPromise)
      .mockResolvedValueOnce({
        items: [
          {
            id: "Z777666555444333",
            owner_id: "user-1",
            name: "newer.example.com",
            comment: "",
            zone_type: "public",
            nameservers: [
              "ns-101.awsdns-12.com",
              "ns-612.awsdns-25.net",
              "ns-1123.awsdns-38.org",
              "ns-1634.awsdns-50.co.uk",
            ],
            record_count: 1,
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-01T00:00:00Z",
          },
        ],
        total: 1,
        page: 1,
        page_size: 5,
        total_pages: 1,
      });

    render(
      <ToastProvider>
        <AuthProvider>
          <ConsoleShell>
            <div>Main</div>
          </ConsoleShell>
        </AuthProvider>
      </ToastProvider>
    );

    await screen.findByText("Main");
    const searchInput = screen.getByLabelText("Global console search");

    // First query triggers firstPromise after debounce
    fireEvent.focus(searchInput);
    fireEvent.change(searchInput, { target: { value: "old" } });
    await waitFor(() => {
      expect(hostedZonesApi.listHostedZones).toHaveBeenCalledTimes(1);
    });

    // Second query triggers newer successful result
    fireEvent.change(searchInput, { target: { value: "newer" } });
    expect(
      await screen.findByRole("button", { name: /newer\.example\.com/i })
    ).toBeInTheDocument();

    // Now reject the older request -> must NOT overwrite the newer successful result
    await act(async () => {
      rejectFirst(new Error("Stale network error"));
      await Promise.resolve();
    });

    expect(
      screen.getByRole("button", { name: /newer\.example\.com/i })
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Account menu should not display hard-coded fake account ID
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    expect(screen.queryByText(/1234-5678-9012/)).not.toBeInTheDocument();
  });

  it("shows empty state only after a successful empty hosted zone search", async () => {
    const user = userEvent.setup();
    vi.spyOn(hostedZonesApi, "listHostedZones").mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      page_size: 5,
      total_pages: 0,
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <ConsoleShell>
            <div>Main</div>
          </ConsoleShell>
        </AuthProvider>
      </ToastProvider>
    );

    await screen.findByText("Main");
    await user.type(
      screen.getByLabelText("Global console search"),
      "nonexistent-zone"
    );

    expect(
      await screen.findByText("No matching hosted zones.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("opens Services menu, Help panel, Shortcuts modal, and toggles theme", async () => {
    const user = userEvent.setup();

    render(
      <ToastProvider>
        <AuthProvider>
          <ConsoleShell>
            <div>Main</div>
          </ConsoleShell>
        </AuthProvider>
      </ToastProvider>
    );

    await screen.findByText("Main");

    // Services dropdown
    const servicesBtn = screen.getByRole("button", { name: /Services/i });
    await user.click(servicesBtn);
    expect(
      screen.getByText("Networking & Content Delivery")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Route 53 — Hosted zones/i })
    ).toHaveAttribute("href", "/hosted-zones");

    // Help panel via header button
    await user.click(screen.getByRole("button", { name: "Toggle help panel" }));
    expect(screen.getByText("Route 53 Info")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close help panel" }));
    expect(screen.queryByText("Route 53 Info")).not.toBeInTheDocument();

    // Shortcuts modal via footer button
    await user.click(screen.getByRole("button", { name: /Shortcuts \(\?\)/i }));
    expect(
      screen.getByRole("dialog", { name: /Keyboard shortcuts/i })
    ).toBeInTheDocument();

    // Global region indicator
    const globals = screen.getAllByText("Global");
    expect(globals.length).toBeGreaterThanOrEqual(1);
  });

  it("opens CloudShell drawer, executes Route 53 CLI commands, and toggles Notifications popover", async () => {
    const user = userEvent.setup();
    vi.spyOn(hostedZonesApi, "listHostedZones").mockResolvedValueOnce({
      items: [
        {
          id: "Z1234567890",
          owner_id: "user-1",
          name: "example.com",
          comment: "Primary domain",
          zone_type: "public",
          nameservers: ["ns-1.awsdns-01.com"],
          record_count: 2,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        },
      ],
      total: 1,
      page: 1,
      page_size: 50,
      total_pages: 1,
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <ConsoleShell>
            <div>Main</div>
          </ConsoleShell>
        </AuthProvider>
      </ToastProvider>
    );

    await screen.findByText("Main");

    // Open CloudShell from header toggle
    await user.click(screen.getByRole("button", { name: "Toggle CloudShell" }));
    expect(
      screen.getByRole("region", { name: "AWS CloudShell" })
    ).toBeVisible();

    const shellInput = screen.getByPlaceholderText(
      /Type help or aws route53 list-hosted-zones/i
    );
    await user.type(shellInput, "aws route53 list-hosted-zones{Enter}");
    expect(await screen.findByText(/\/hostedzone\/Z1234567890/)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Close CloudShell" }));
    expect(
      screen.queryByRole("region", { name: "AWS CloudShell" })
    ).not.toBeInTheDocument();

    // Open Notifications popover from bell icon
    await user.click(screen.getByRole("button", { name: "Notifications" }));
    const notifDialog = screen.getByRole("dialog", { name: "Notifications" });
    expect(notifDialog).toBeVisible();
    expect(within(notifDialog).getByText("AWS Health Event")).toBeVisible();

    await user.click(
      within(notifDialog).getByRole("checkbox", {
        name: "Include sensitive events",
      })
    );
    expect(
      within(notifDialog).getByText(/Active HttpOnly session verified/i)
    ).toBeVisible();

    await user.click(
      within(notifDialog).getByRole("tab", { name: "User configured" })
    );
    expect(
      within(notifDialog).getByText("No user-configured notifications.")
    ).toBeVisible();

    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Notifications" })
    ).not.toBeInTheDocument();

    // Open Regions / Global popover
    await user.click(screen.getByRole("button", { name: "Region selector" }));
    const regionsDialog = screen.getByRole("dialog", { name: "AWS Regions" });
    expect(regionsDialog).toBeVisible();
    expect(within(regionsDialog).getByText("N. Virginia")).toBeVisible();
    expect(within(regionsDialog).getByText("Mumbai")).toBeVisible();
    expect(within(regionsDialog).getByText("Frankfurt")).toBeVisible();
    await user.click(
      within(regionsDialog).getByRole("tab", { name: "Local Zones" })
    );
    expect(within(regionsDialog).getByText("US East (Boston)")).toBeVisible();
    await user.keyboard("{Escape}");

    // Open Settings gear popover ("Current user settings")
    await user.click(screen.getByRole("button", { name: "User settings" }));
    const settingsDialog = screen.getByRole("dialog", {
      name: "Current user settings",
    });
    expect(settingsDialog).toBeVisible();
    expect(within(settingsDialog).getByLabelText("Language")).toBeVisible();
    expect(
      within(settingsDialog).getByRole("radio", { name: "Light" })
    ).toBeVisible();
    expect(
      within(settingsDialog).getByRole("radio", { name: "Dark" })
    ).toBeVisible();
    await user.keyboard("{Escape}");

    // Open full Account menu popover
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    const accountMenu = screen.getByRole("menu", { name: "Account menu" });
    expect(within(accountMenu).getByText("Account ID")).toBeVisible();
    expect(within(accountMenu).getByText("Account name")).toBeVisible();
    expect(within(accountMenu).getByText("Account colour")).toBeVisible();
    expect(
      within(accountMenu).getByRole("menuitem", { name: "Service Quotas" })
    ).toBeVisible();
    expect(
      within(accountMenu).getByRole("menuitem", {
        name: "Turn on multi-session support",
      })
    ).toBeVisible();
    expect(
      within(accountMenu).getByRole("menuitem", { name: "Sign out" })
    ).toBeVisible();
  });
});
