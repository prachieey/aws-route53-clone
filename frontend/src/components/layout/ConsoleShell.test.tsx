import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToastProvider } from "@/components/ui";
import { AuthProvider, type AuthUser } from "@/features/auth";
import * as authApi from "@/features/auth/auth-api";
import { ConsoleShell, CONSOLE_NAV_ITEMS } from "./index";

const mockReplace = vi.fn();
let mockPathname = "/hosted-zones";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: vi.fn(),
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
      screen.getByRole("link", { name: "Hosted Zones" })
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
    expect(screen.getByText("admin@route53.local")).toBeVisible();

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
    const profilesLink = within(drawer).getByRole("link", { name: "Profiles" });

    // Initial focus moves to close button inside drawer
    expect(closeMenuBtn).toHaveFocus();

    // Shift+Tab from first element wraps to last link ("Profiles")
    await user.tab({ shift: true });
    expect(profilesLink).toHaveFocus();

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
});
