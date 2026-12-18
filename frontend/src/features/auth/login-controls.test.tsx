import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api-client";
import {
  getActiveSessionSlotHeader,
  getOrCreateTabSessionSlot,
  isMultiSessionEnabled,
  LEGACY_TAB_SLOT_STORAGE_KEY,
  MULTI_SESSION_CHANGE_EVENT,
  MULTI_SESSION_STORAGE_KEY,
  SESSION_SLOT_HEADER_NAME,
  TAB_SLOT_STORAGE_KEY,
} from "@/lib/session-mode";
import { ThemeProvider } from "@/features/theme";
import { AuthProvider, useAuth } from "./AuthProvider";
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

  afterEach(() => {
    vi.unstubAllGlobals();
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

  it("toggles between IAM user sign in and Root user sign in modes", async () => {
    const user = userEvent.setup();
    renderLoginPage();

    expect(
      await screen.findByRole("heading", { name: "IAM user sign in" })
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(/Account ID \(12 digits\) or account alias/i)
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Sign in using root user email" })
    );
    expect(
      screen.getByRole("heading", { name: "Root user sign in" })
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText(/Account ID \(12 digits\) or account alias/i)
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Sign in using IAM user" })
    );
    expect(
      screen.getByRole("heading", { name: "IAM user sign in" })
    ).toBeInTheDocument();
  });

  it("reports multi-session as unavailable and keeps it disabled when Web Crypto is unavailable", async () => {
    vi.stubGlobal("crypto", undefined);
    const user = userEvent.setup();
    renderLoginPage();

    const trigger = await screen.findByRole("button", {
      name: /Multi-session unavailable/i,
    });
    expect(isMultiSessionEnabled()).toBe(false);

    await user.click(trigger);
    expect(
      screen.getByRole("dialog", { name: "Multi-session settings" })
    ).toBeVisible();
    expect(screen.getByText("Unavailable")).toBeInTheDocument();
    expect(
      screen.getByText(/Web Crypto is not available/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Enable multi-session" })
    ).toBeDisabled();
    expect(window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY)).toBeNull();
  });

  it("preserves an authenticated legacy-slot session on restore, sends the legacy slot header on logout, and uses v2 for new sessions", async () => {
    vi.restoreAllMocks();
    const legacySlot = "t_legacy1234";
    window.localStorage.setItem(MULTI_SESSION_STORAGE_KEY, "true");
    window.sessionStorage.setItem(LEGACY_TAB_SLOT_STORAGE_KEY, legacySlot);

    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.endsWith("/api/v1/auth/me")) {
        return new Response(
          JSON.stringify({
            id: "u_legacy",
            email: "legacy@example.com",
            full_name: "Legacy User",
            created_at: "2026-01-01T00:00:00Z",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }
        );
      }
      return new Response(
        JSON.stringify({ message: "Signed out successfully." }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    function LegacySessionProbe() {
      const { user, logout } = useAuth();
      return (
        <div>
          <span>{user ? `Signed in: ${user.email}` : "Signed out"}</span>
          <button type="button" onClick={() => void logout()}>
            Sign out legacy
          </button>
        </div>
      );
    }

    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <AuthProvider>
          <LegacySessionProbe />
          <LoginPage />
        </AuthProvider>
      </ThemeProvider>
    );

    expect(
      await screen.findByText("Signed in: legacy@example.com")
    ).toBeInTheDocument();

    const trigger = await screen.findByRole("button", {
      name: /Multi-session enabled/i,
    });
    const meCallInit = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(
      (meCallInit?.headers as Record<string, string>)?.[
        SESSION_SLOT_HEADER_NAME
      ]
    ).toBe(legacySlot);
    expect(isMultiSessionEnabled()).toBe(true);
    expect(getActiveSessionSlotHeader()).toEqual({
      [SESSION_SLOT_HEADER_NAME]: legacySlot,
    });
    expect(window.sessionStorage.getItem(LEGACY_TAB_SLOT_STORAGE_KEY)).toBe(
      legacySlot
    );
    expect(window.sessionStorage.getItem(TAB_SLOT_STORAGE_KEY)).toBeNull();

    await user.click(trigger);
    expect(
      screen.getByText(`Active tab slot: ${legacySlot}`)
    ).toBeInTheDocument();

    // Logout sends the legacy slot header so backend revokes the legacy cookie, then clears legacy slot
    await user.click(screen.getByRole("button", { name: "Sign out legacy" }));
    await waitFor(() =>
      expect(screen.getByText("Signed out")).toBeInTheDocument()
    );

    const logoutCallInit = fetchMock.mock.calls[1]?.[1] as
      | RequestInit
      | undefined;
    expect(
      (logoutCallInit?.headers as Record<string, string>)?.[
        SESSION_SLOT_HEADER_NAME
      ]
    ).toBe(legacySlot);
    expect(
      window.sessionStorage.getItem(LEGACY_TAB_SLOT_STORAGE_KEY)
    ).toBeNull();

    // Subsequent session uses a fresh v2 Web Crypto slot
    const nextSlot = getOrCreateTabSessionSlot();
    expect(nextSlot).toMatch(/^t_[0-9a-f]{12}$/);
    expect(nextSlot).not.toBe(legacySlot);
    expect(window.sessionStorage.getItem(TAB_SLOT_STORAGE_KEY)).toBe(nextSlot);
  });

  it("shows unavailable storage state and produces no header when preference is true but sessionStorage is unavailable", async () => {
    window.localStorage.setItem(MULTI_SESSION_STORAGE_KEY, "true");
    const originalGetItem = Storage.prototype.getItem;
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (
      this: Storage,
      key: string
    ) {
      if (this === window.sessionStorage) {
        throw new DOMException("Storage disabled", "SecurityError");
      }
      return originalGetItem.call(this, key);
    });

    const user = userEvent.setup();
    renderLoginPage();

    const trigger = await screen.findByRole("button", {
      name: /Multi-session unavailable/i,
    });
    expect(isMultiSessionEnabled()).toBe(false);
    expect(getActiveSessionSlotHeader()).toEqual({});

    await user.click(trigger);
    expect(screen.getByText("Unavailable")).toBeInTheDocument();
    expect(screen.queryByText(/Active tab slot:/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/browser storage could not save the preference/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Enable multi-session" })
    ).toBeDisabled();
  });

  it("displays unavailable storage state and dispatches no event when localStorage.setItem throws", async () => {
    const originalSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string
    ) {
      if (this === window.localStorage && key === MULTI_SESSION_STORAGE_KEY) {
        throw new DOMException("Storage disabled", "SecurityError");
      }
      return originalSetItem.call(this, key, value);
    });

    const onChange = vi.fn();
    window.addEventListener(MULTI_SESSION_CHANGE_EVENT, onChange);

    try {
      const user = userEvent.setup();
      renderLoginPage();

      const trigger = await screen.findByRole("button", {
        name: /Multi-session disabled/i,
      });
      await user.click(trigger);
      await user.click(
        screen.getByRole("button", { name: "Enable multi-session" })
      );

      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: /Multi-session unavailable/i })
        ).toBeInTheDocument()
      );
      expect(screen.getByText("Unavailable")).toBeInTheDocument();
      expect(
        screen.getByText(/browser storage could not save the preference/i)
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Enable multi-session" })
      ).toBeDisabled();
      expect(isMultiSessionEnabled()).toBe(false);
      expect(getActiveSessionSlotHeader()).toEqual({});
      expect(onChange).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener(MULTI_SESSION_CHANGE_EVENT, onChange);
    }
  });

  it("preserves legacy slot on logout network failure and sends original legacy slot header on retry", async () => {
    vi.restoreAllMocks();
    const legacySlot = "t_legacy_net1";
    window.localStorage.setItem(MULTI_SESSION_STORAGE_KEY, "true");
    window.sessionStorage.setItem(LEGACY_TAB_SLOT_STORAGE_KEY, legacySlot);

    let logoutAttempt = 0;
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.endsWith("/api/v1/auth/me")) {
        return new Response(
          JSON.stringify({
            id: "u_legacy",
            email: "legacy@example.com",
            full_name: "Legacy User",
            created_at: "2026-01-01T00:00:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      logoutAttempt += 1;
      if (logoutAttempt === 1) {
        throw new TypeError("Failed to fetch");
      }
      return new Response(
        JSON.stringify({ message: "Signed out successfully." }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const logoutErrors: unknown[] = [];
    function LogoutRetryProbe() {
      const { user, logout } = useAuth();
      return (
        <div>
          <span>{user ? `Signed in: ${user.email}` : "Signed out"}</span>
          <button
            type="button"
            onClick={() => {
              void logout().catch((err: unknown) => {
                logoutErrors.push(err);
              });
            }}
          >
            Trigger logout
          </button>
        </div>
      );
    }

    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <AuthProvider>
          <LogoutRetryProbe />
        </AuthProvider>
      </ThemeProvider>
    );

    expect(
      await screen.findByText("Signed in: legacy@example.com")
    ).toBeInTheDocument();

    // First logout fails with network error -> legacy slot must be preserved
    await user.click(screen.getByRole("button", { name: "Trigger logout" }));
    await waitFor(() => expect(logoutErrors).toHaveLength(1));

    expect(
      window.sessionStorage.getItem(LEGACY_TAB_SLOT_STORAGE_KEY)
    ).toBe(legacySlot);
    expect(getActiveSessionSlotHeader()).toEqual({
      [SESSION_SLOT_HEADER_NAME]: legacySlot,
    });

    // Retry logout -> sends original legacy slot header and clears legacy slot on success
    await user.click(screen.getByRole("button", { name: "Trigger logout" }));
    await waitFor(() =>
      expect(
        window.sessionStorage.getItem(LEGACY_TAB_SLOT_STORAGE_KEY)
      ).toBeNull()
    );

    const retryInit = fetchMock.mock.calls[2]?.[1] as RequestInit | undefined;
    expect(
      (retryInit?.headers as Record<string, string>)?.[
        SESSION_SLOT_HEADER_NAME
      ]
    ).toBe(legacySlot);
  });

  it("preserves legacy slot on logout server error (500) and sends original legacy slot header on retry", async () => {
    vi.restoreAllMocks();
    const legacySlot = "t_legacy_500a";
    window.localStorage.setItem(MULTI_SESSION_STORAGE_KEY, "true");
    window.sessionStorage.setItem(LEGACY_TAB_SLOT_STORAGE_KEY, legacySlot);

    let logoutAttempt = 0;
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.endsWith("/api/v1/auth/me")) {
        return new Response(
          JSON.stringify({
            id: "u_legacy",
            email: "legacy@example.com",
            full_name: "Legacy User",
            created_at: "2026-01-01T00:00:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      logoutAttempt += 1;
      if (logoutAttempt === 1) {
        return new Response(
          JSON.stringify({
            code: "INTERNAL_SERVER_ERROR",
            message: "Temporary server failure",
          }),
          { status: 500, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({ message: "Signed out successfully." }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const logoutErrors: unknown[] = [];
    function LogoutRetryProbe() {
      const { user, logout } = useAuth();
      return (
        <div>
          <span>{user ? `Signed in: ${user.email}` : "Signed out"}</span>
          <button
            type="button"
            onClick={() => {
              void logout().catch((err: unknown) => {
                logoutErrors.push(err);
              });
            }}
          >
            Trigger logout
          </button>
        </div>
      );
    }

    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <AuthProvider>
          <LogoutRetryProbe />
        </AuthProvider>
      </ThemeProvider>
    );

    expect(
      await screen.findByText("Signed in: legacy@example.com")
    ).toBeInTheDocument();

    // First logout fails with 500 -> legacy slot must be preserved
    await user.click(screen.getByRole("button", { name: "Trigger logout" }));
    await waitFor(() => expect(logoutErrors).toHaveLength(1));

    expect(
      window.sessionStorage.getItem(LEGACY_TAB_SLOT_STORAGE_KEY)
    ).toBe(legacySlot);
    expect(getActiveSessionSlotHeader()).toEqual({
      [SESSION_SLOT_HEADER_NAME]: legacySlot,
    });

    // Retry logout -> sends original legacy slot header and clears legacy slot on success
    await user.click(screen.getByRole("button", { name: "Trigger logout" }));
    await waitFor(() =>
      expect(
        window.sessionStorage.getItem(LEGACY_TAB_SLOT_STORAGE_KEY)
      ).toBeNull()
    );

    const retryInit = fetchMock.mock.calls[2]?.[1] as RequestInit | undefined;
    expect(
      (retryInit?.headers as Record<string, string>)?.[
        SESSION_SLOT_HEADER_NAME
      ]
    ).toBe(legacySlot);
  });

  it("keeps single-session logout unchanged without sending X-Session-Slot header", async () => {
    vi.restoreAllMocks();
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.endsWith("/api/v1/auth/me")) {
        return new Response(
          JSON.stringify({
            id: "u_single",
            email: "single@example.com",
            full_name: "Single User",
            created_at: "2026-01-01T00:00:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({ message: "Signed out successfully." }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    function SingleSessionProbe() {
      const { user, logout } = useAuth();
      return (
        <div>
          <span>{user ? `Signed in: ${user.email}` : "Signed out"}</span>
          <button type="button" onClick={() => void logout()}>
            Sign out single
          </button>
        </div>
      );
    }

    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <AuthProvider>
          <SingleSessionProbe />
        </AuthProvider>
      </ThemeProvider>
    );

    expect(
      await screen.findByText("Signed in: single@example.com")
    ).toBeInTheDocument();
    expect(isMultiSessionEnabled()).toBe(false);

    await user.click(screen.getByRole("button", { name: "Sign out single" }));
    await waitFor(() =>
      expect(screen.getByText("Signed out")).toBeInTheDocument()
    );

    const logoutInit = fetchMock.mock.calls[1]?.[1] as RequestInit | undefined;
    expect(
      (logoutInit?.headers as Record<string, string>)?.[
        SESSION_SLOT_HEADER_NAME
      ]
    ).toBeUndefined();
  });

  it("keeps UI unavailable, dispatches no enabled event, and omits X-Session-Slot when localStorage.getItem throws while setItem succeeds", async () => {
    const originalGetItem = Storage.prototype.getItem;
    let blockLocalStorageReads = false;
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (
      this: Storage,
      key: string
    ) {
      if (blockLocalStorageReads && this === window.localStorage) {
        throw new DOMException("Storage read blocked", "SecurityError");
      }
      return originalGetItem.call(this, key);
    });

    const onChange = vi.fn();
    window.addEventListener(MULTI_SESSION_CHANGE_EVENT, onChange);

    try {
      const user = userEvent.setup();
      const { unmount } = renderLoginPage();

      // Open popover while initially readable, then block localStorage.getItem before clicking Enable
      const trigger = await screen.findByRole("button", {
        name: /Multi-session disabled/i,
      });
      await user.click(trigger);

      blockLocalStorageReads = true;
      await user.click(
        screen.getByRole("button", { name: "Enable multi-session" })
      );

      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: /Multi-session unavailable/i })
        ).toBeInTheDocument()
      );
      expect(
        screen.queryByRole("button", { name: /Multi-session enabled/i })
      ).not.toBeInTheDocument();
      expect(screen.getByText("Unavailable")).toBeInTheDocument();
      expect(screen.queryByText(/Active tab slot:/i)).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Enable multi-session" })
      ).toBeDisabled();
      expect(onChange).not.toHaveBeenCalled();
      expect(isMultiSessionEnabled()).toBe(false);
      expect(window.sessionStorage.getItem(TAB_SLOT_STORAGE_KEY)).toBeNull();
      expect(getActiveSessionSlotHeader()).toEqual({});

      // Remount while localStorage.getItem continues throwing -> stays unavailable on initial load
      unmount();
      renderLoginPage();
      expect(
        await screen.findByRole("button", {
          name: /Multi-session unavailable/i,
        })
      ).toBeInTheDocument();
      expect(isMultiSessionEnabled()).toBe(false);
      expect(getActiveSessionSlotHeader()).toEqual({});
    } finally {
      window.removeEventListener(MULTI_SESSION_CHANGE_EVENT, onChange);
    }
  });
});
