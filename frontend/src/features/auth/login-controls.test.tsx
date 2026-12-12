import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api-client";
import {
  getActiveSessionSlotHeader,
  isMultiSessionEnabled,
  MULTI_SESSION_STORAGE_KEY,
  SESSION_SLOT_HEADER_NAME,
} from "@/lib/session-mode";
import { ThemeProvider } from "@/features/theme";
import { AuthProvider } from "./AuthProvider";
import * as authApi from "./auth-api";
import LoginPage from "@/app/login/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: vi.fn(),
    push: vi.fn(),
  }),
  usePathname: () => "/login",
  useSearchParams: () => new URLSearchParams(),
}));

function renderLoginPage() {
  return render(
    <ThemeProvider>
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    </ThemeProvider>
  );
}

describe("LoginPage Language & Multi-session Controls", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.spyOn(authApi, "getCurrentUser").mockRejectedValue(
      new ApiError(401, { code: "UNAUTHORIZED", message: "Not authenticated." })
    );
  });

  it("opens and closes the Language dropdown, selects English (US), and persists preference", async () => {
    const user = userEvent.setup();
    const { unmount } = renderLoginPage();

    const trigger = await screen.findByRole("button", {
      name: "Language selector",
    });
    expect(trigger).toHaveTextContent("English (US)");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    const option = screen.getByRole("option", { name: "English (US)" });
    expect(option).toHaveAttribute("aria-selected", "true");
    expect(
      screen.getByText("Only English (US) is supported in this local clone.")
    ).toBeInTheDocument();

    await user.click(option);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(window.localStorage.getItem("route53_language")).toBe("en-US");
    expect(document.documentElement.lang).toBe("en-US");

    // Verify persistence after remount
    unmount();
    renderLoginPage();
    expect(
      await screen.findByRole("button", { name: "Language selector" })
    ).toHaveTextContent("English (US)");
  });

  it("toggles Multi-session support, persists across refresh, and scopes X-Session-Slot header per tab", async () => {
    const user = userEvent.setup();
    const { unmount } = renderLoginPage();

    const trigger = await screen.findByRole("button", {
      name: /Multi-session disabled/i,
    });
    expect(isMultiSessionEnabled()).toBe(false);
    expect(getActiveSessionSlotHeader()).toEqual({});

    // Open popover and enable multi-session
    await user.click(trigger);
    expect(
      screen.getByRole("dialog", { name: "Multi-session settings" })
    ).toBeVisible();

    await user.click(
      screen.getByRole("button", { name: "Enable multi-session" })
    );

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Multi-session enabled/i })
      ).toBeInTheDocument()
    );
    expect(window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY)).toBe("true");
    const slotHeaders = getActiveSessionSlotHeader();
    expect(slotHeaders[SESSION_SLOT_HEADER_NAME]).toMatch(/^t_[0-9a-f]{12}$/);

    // Persist across remount
    unmount();
    renderLoginPage();
    const persistedTrigger = await screen.findByRole("button", {
      name: /Multi-session enabled/i,
    });

    // Open again and verify active tab slot is shown, then disable
    await user.click(persistedTrigger);
    expect(screen.getByText(/Active tab slot: t_/i)).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Disable multi-session" })
    );

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Multi-session disabled/i })
      ).toBeInTheDocument()
    );
    expect(window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY)).toBe(
      "false"
    );
    expect(getActiveSessionSlotHeader()).toEqual({});
  });
});
