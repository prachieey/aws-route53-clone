import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api-client";
import {
  AuthProvider,
  LoginForm,
  RequireAuth,
  getSafeRedirectPath,
  useAuth,
  type AuthUser,
} from "./index";
import * as authApi from "./auth-api";
import LoginPage from "@/app/login/page";

const mockReplace = vi.fn();
let mockPathname = "/hosted-zones";
let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: vi.fn(),
  }),
  usePathname: () => mockPathname,
  useSearchParams: () => mockSearchParams,
}));

const sampleUser: AuthUser = {
  id: "user-1",
  email: "admin@route53.local",
  full_name: "Route 53 Admin",
  created_at: "2026-01-01T00:00:00Z",
};

describe("getSafeRedirectPath", () => {
  it("allows safe relative paths and query strings within permitted decode depth", () => {
    expect(getSafeRedirectPath("/hosted-zones")).toBe("/hosted-zones");
    expect(getSafeRedirectPath("/hosted-zones?page=2&q=example.com")).toBe(
      "/hosted-zones?page=2&q=example.com"
    );
    expect(getSafeRedirectPath("/hosted-zones?q=a%20b")).toBe(
      "/hosted-zones?q=a%20b"
    );
    expect(getSafeRedirectPath("/hosted-zones/Z123?tab=records#top")).toBe(
      "/hosted-zones/Z123?tab=records#top"
    );
  });

  it("rejects external URLs, protocol-relative paths, over-depth/encoded variants, malformed encoding, and login loops", () => {
    expect(getSafeRedirectPath(null)).toBe("/");
    expect(getSafeRedirectPath("")).toBe("/");
    expect(getSafeRedirectPath("https://evil.example")).toBe("/");
    expect(getSafeRedirectPath("http://evil.example/hosted-zones")).toBe("/");
    expect(getSafeRedirectPath("javascript:alert(1)")).toBe("/");
    expect(getSafeRedirectPath("//evil.example/path")).toBe("/");
    expect(getSafeRedirectPath("/%2f/evil.example")).toBe("/");
    expect(getSafeRedirectPath("/%2Fevil.example")).toBe("/");
    expect(getSafeRedirectPath("/%252Fevil.example")).toBe("/");
    expect(getSafeRedirectPath("/%2525252F%2525252Fevil.example")).toBe("/");
    expect(getSafeRedirectPath("/%252525252F%252525252Fevil.example")).toBe(
      "/"
    );
    expect(getSafeRedirectPath("/%2525252f%2525252Fevil.example")).toBe("/");
    expect(getSafeRedirectPath("/%2525255c%2525255Cevil.example")).toBe("/");
    expect(getSafeRedirectPath("%2f%2fevil.example")).toBe("/");
    expect(getSafeRedirectPath("/\\evil")).toBe("/");
    expect(getSafeRedirectPath("/%5cevil.example")).toBe("/");
    expect(getSafeRedirectPath("/%5Cevil.example")).toBe("/");
    expect(getSafeRedirectPath("/%zz")).toBe("/");
    expect(getSafeRedirectPath("/%25zz")).toBe("/");
    expect(getSafeRedirectPath("/hosted-zones%E0%A4%A")).toBe("/");
    expect(getSafeRedirectPath("/login")).toBe("/");
    expect(getSafeRedirectPath("/login?next=/hosted-zones")).toBe("/");
    expect(getSafeRedirectPath("/login/callback")).toBe("/");
    expect(getSafeRedirectPath("/%6cogin")).toBe("/");
  });
});

describe("Authentication Flow", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockReplace.mockReset();
    mockPathname = "/hosted-zones";
    mockSearchParams = new URLSearchParams();
  });

  it("validates email and password fields before calling login API", async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, "getCurrentUser").mockRejectedValue(
      new ApiError(401, { code: "UNAUTHORIZED", message: "Not authenticated." })
    );
    const loginSpy = vi.spyOn(authApi, "loginRequest");

    render(
      <AuthProvider>
        <LoginForm />
      </AuthProvider>
    );

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled()
    );

    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Email address is required.")).toBeInTheDocument();
    expect(screen.getByText("Password is required.")).toBeInTheDocument();
    expect(loginSpy).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Email address"), "invalid-email");
    await user.type(screen.getByLabelText("Password"), "secret123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
    expect(loginSpy).not.toHaveBeenCalled();
  });

  it("submits valid credentials and invokes onSuccess on successful login", async () => {
    const user = userEvent.setup();
    const onSuccess = vi.fn();

    vi.spyOn(authApi, "getCurrentUser").mockRejectedValue(
      new ApiError(401, { code: "UNAUTHORIZED", message: "Not authenticated." })
    );
    const loginSpy = vi.spyOn(authApi, "loginRequest").mockResolvedValue({
      user: sampleUser,
      expires_at: "2026-01-02T00:00:00Z",
    });

    render(
      <AuthProvider>
        <LoginForm onSuccess={onSuccess} />
      </AuthProvider>
    );

    await user.type(
      screen.getByLabelText("Email address"),
      "  admin@route53.local  "
    );
    await user.type(screen.getByLabelText("Password"), "DemoPassword123!");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(loginSpy).toHaveBeenCalledWith({
      email: "admin@route53.local",
      password: "DemoPassword123!",
    });
  });

  it("displays an error alert when login fails with invalid credentials", async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, "getCurrentUser").mockRejectedValue(
      new ApiError(401, { code: "UNAUTHORIZED", message: "Not authenticated." })
    );
    vi.spyOn(authApi, "loginRequest").mockRejectedValue(
      new ApiError(401, {
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password.",
      })
    );

    render(
      <AuthProvider>
        <LoginForm />
      </AuthProvider>
    );

    await user.type(
      screen.getByLabelText("Email address"),
      "admin@route53.local"
    );
    await user.type(screen.getByLabelText("Password"), "wrong-pass");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid email or password."
    );
  });

  it("shows session-expired notice when /auth/me returns SESSION_EXPIRED", async () => {
    vi.spyOn(authApi, "getCurrentUser").mockRejectedValue(
      new ApiError(401, {
        code: "SESSION_EXPIRED",
        message: "Session expired.",
      })
    );

    render(
      <AuthProvider>
        <LoginForm />
      </AuthProvider>
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Your session has expired. Please sign in again."
    );
  });

  it("redirects unauthenticated users from RequireAuth to /login with next path", async () => {
    vi.spyOn(authApi, "getCurrentUser").mockRejectedValue(
      new ApiError(401, { code: "UNAUTHORIZED", message: "Not authenticated." })
    );

    render(
      <AuthProvider>
        <RequireAuth>
          <div>Protected Console Content</div>
        </RequireAuth>
      </AuthProvider>
    );

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith(
        "/login?next=%2Fhosted-zones"
      )
    );
    expect(
      screen.queryByText("Protected Console Content")
    ).not.toBeInTheDocument();
  });

  it("restores session on mount, renders protected content, and clears user on logout", async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, "getCurrentUser").mockResolvedValue(sampleUser);
    const logoutSpy = vi
      .spyOn(authApi, "logoutRequest")
      .mockResolvedValue({ message: "Signed out successfully." });

    function ProtectedView() {
      const { user: currentUser, logout } = useAuth();
      return (
        <div>
          <p>Welcome {currentUser?.full_name}</p>
          <button type="button" onClick={() => void logout()}>
            Sign out
          </button>
        </div>
      );
    }

    render(
      <AuthProvider>
        <RequireAuth>
          <ProtectedView />
        </RequireAuth>
      </AuthProvider>
    );

    expect(
      await screen.findByText("Welcome Route 53 Admin")
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    await waitFor(() => expect(logoutSpy).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith("/login?next=%2Fhosted-zones")
    );
  });

  it("redirects already-authenticated users away from /login to safe next path", async () => {
    mockSearchParams = new URLSearchParams("next=/hosted-zones");
    vi.spyOn(authApi, "getCurrentUser").mockResolvedValue(sampleUser);

    render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    );

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith("/hosted-zones")
    );
  });

  it("enforces 64-char local part and 254-char total email length limits before calling API", async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, "getCurrentUser").mockRejectedValue(
      new ApiError(401, { code: "UNAUTHORIZED", message: "Auth required" })
    );
    const loginSpy = vi.spyOn(authApi, "loginRequest").mockResolvedValue({
      user: sampleUser,
      expires_at: "2026-01-02T00:00:00Z",
    });

    render(
      <AuthProvider>
        <LoginForm />
      </AuthProvider>
    );

    const emailInput = screen.getByLabelText("Email address");
    const passwordInput = screen.getByLabelText("Password");
    const submitButton = screen.getByRole("button", { name: "Sign in" });

    // 1) 65-character local part -> rejected before API call
    const tooLongLocal = `${"a".repeat(65)}@example.com`;
    await user.type(emailInput, tooLongLocal);
    await user.type(passwordInput, "ValidPassword!123");
    await user.click(submitButton);

    expect(
      await screen.findByText("Enter a valid email address.")
    ).toBeInTheDocument();
    expect(loginSpy).not.toHaveBeenCalled();

    // 2) Email > 254 characters (valid 64-char local + valid labels totaling 257 chars) -> rejected before API call
    const tooLongTotal = `${"a".repeat(64)}@${"b".repeat(62)}.${"c".repeat(62)}.${"d".repeat(62)}.com`;
    expect(tooLongTotal.length).toBeGreaterThan(254);
    await user.clear(emailInput);
    await user.type(emailInput, tooLongTotal);
    await user.click(submitButton);

    expect(
      await screen.findByText("Enter a valid email address.")
    ).toBeInTheDocument();
    expect(loginSpy).not.toHaveBeenCalled();

    // 3) Valid email within both limits (64-char local part, total <= 254) -> calls API
    const validBoundaryEmail = `${"a".repeat(64)}@example.com`;
    expect(validBoundaryEmail.length).toBeLessThanOrEqual(254);
    await user.clear(emailInput);
    await user.type(emailInput, validBoundaryEmail);
    await user.click(submitButton);

    await waitFor(() =>
      expect(loginSpy).toHaveBeenCalledWith({
        email: validBoundaryEmail,
        password: "ValidPassword!123",
      })
    );
  });

  it("validates and submits the account registration flow", async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, "getCurrentUser").mockRejectedValue(
      new ApiError(401, { code: "UNAUTHORIZED", message: "Auth required" })
    );
    const registerSpy = vi.spyOn(authApi, "registerRequest").mockResolvedValue({
      user: {
        id: "user-eval",
        email: "evaluator@example.com",
        full_name: "Route 53 Evaluator",
        created_at: "2026-01-02T00:00:00Z",
      },
      expires_at: "2026-01-03T00:00:00Z",
    });
    const onSuccess = vi.fn();

    render(
      <AuthProvider>
        <LoginForm onSuccess={onSuccess} />
      </AuthProvider>
    );

    await user.click(
      screen.getByRole("button", { name: "Create a new account" })
    );

    expect(
      screen.getByRole("heading", { name: "Create account" })
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute(
      "autocomplete",
      "new-password"
    );

    // Submit empty registration form -> validation errors
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(
      screen.getByText("Full name must be at least 2 characters.")
    ).toBeInTheDocument();
    expect(screen.getByText("Email address is required.")).toBeInTheDocument();
    expect(screen.getByText("Password is required.")).toBeInTheDocument();
    expect(registerSpy).not.toHaveBeenCalled();

    // Short password -> rejected
    await user.type(screen.getByLabelText(/Full name/i), "Route 53 Evaluator");
    await user.type(
      screen.getByLabelText("Email address"),
      "evaluator@example.com"
    );
    await user.type(screen.getByLabelText("Password"), "short");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(
      screen.getByText("Password must be at least 8 characters.")
    ).toBeInTheDocument();
    expect(registerSpy).not.toHaveBeenCalled();

    // Valid password -> submits registration
    await user.clear(screen.getByLabelText("Password"));
    await user.type(screen.getByLabelText("Password"), "StrongPass!2026");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() =>
      expect(registerSpy).toHaveBeenCalledWith({
        email: "evaluator@example.com",
        full_name: "Route 53 Evaluator",
        password: "StrongPass!2026",
      })
    );
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });
});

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

const secondUser: AuthUser = {
  id: "user-2",
  email: "ops@route53.local",
  full_name: "DNS Operator",
  created_at: "2026-01-02T00:00:00Z",
};

describe("AuthProvider stale request race protection", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockReplace.mockReset();
    mockPathname = "/hosted-zones";
    mockSearchParams = new URLSearchParams();
  });

  function AuthInspector() {
    const { user, status, sessionExpiredMessage, login, logout, refreshSession } =
      useAuth();
    return (
      <div>
        <div data-testid="auth-status">{status}</div>
        <div data-testid="auth-user">{user?.email ?? "none"}</div>
        <div data-testid="auth-expired">{sessionExpiredMessage ?? "none"}</div>
        <button
          type="button"
          onClick={() =>
            void login({
              email: secondUser.email,
              password: "Password123!",
            }).catch(() => undefined)
          }
        >
          Trigger login
        </button>
        <button type="button" onClick={() => void logout()}>
          Trigger logout
        </button>
        <button type="button" onClick={() => void refreshSession()}>
          Trigger refresh
        </button>
      </div>
    );
  }

  it("1. ignores an older /me response that resolves after logout", async () => {
    const user = userEvent.setup();
    const pendingMe = createDeferred<AuthUser>();
    vi.spyOn(authApi, "getCurrentUser").mockReturnValueOnce(pendingMe.promise);
    vi.spyOn(authApi, "logoutRequest").mockResolvedValue({
      message: "Signed out successfully.",
    });

    render(
      <AuthProvider>
        <AuthInspector />
      </AuthProvider>
    );

    expect(screen.getByTestId("auth-status")).toHaveTextContent("loading");

    await user.click(screen.getByRole("button", { name: "Trigger logout" }));

    await waitFor(() =>
      expect(screen.getByTestId("auth-status")).toHaveTextContent(
        "unauthenticated"
      )
    );

    await act(async () => {
      pendingMe.resolve(sampleUser);
      await pendingMe.promise;
    });

    expect(screen.getByTestId("auth-status")).toHaveTextContent(
      "unauthenticated"
    );
    expect(screen.getByTestId("auth-user")).toHaveTextContent("none");
  });

  it("2. ignores an older /me response that resolves or rejects after successful login", async () => {
    const user = userEvent.setup();
    const pendingMe = createDeferred<AuthUser>();
    vi.spyOn(authApi, "getCurrentUser").mockReturnValueOnce(pendingMe.promise);
    vi.spyOn(authApi, "loginRequest").mockResolvedValue({
      user: secondUser,
      expires_at: "2026-01-03T00:00:00Z",
    });

    render(
      <AuthProvider>
        <AuthInspector />
      </AuthProvider>
    );

    await user.click(screen.getByRole("button", { name: "Trigger login" }));

    await waitFor(() =>
      expect(screen.getByTestId("auth-user")).toHaveTextContent(
        secondUser.email
      )
    );
    expect(screen.getByTestId("auth-status")).toHaveTextContent(
      "authenticated"
    );

    await act(async () => {
      pendingMe.resolve(sampleUser);
      await pendingMe.promise;
    });

    expect(screen.getByTestId("auth-status")).toHaveTextContent(
      "authenticated"
    );
    expect(screen.getByTestId("auth-user")).toHaveTextContent(secondUser.email);
  });

  it("3. applies only the latest response when overlapping refresh requests resolve out of order", async () => {
    const user = userEvent.setup();
    const firstRefresh = createDeferred<AuthUser>();
    const secondRefresh = createDeferred<AuthUser>();

    vi.spyOn(authApi, "getCurrentUser")
      .mockReturnValueOnce(firstRefresh.promise)
      .mockReturnValueOnce(secondRefresh.promise);

    render(
      <AuthProvider>
        <AuthInspector />
      </AuthProvider>
    );

    await user.click(screen.getByRole("button", { name: "Trigger refresh" }));

    await act(async () => {
      secondRefresh.resolve(secondUser);
      await secondRefresh.promise;
    });

    expect(screen.getByTestId("auth-user")).toHaveTextContent(secondUser.email);

    await act(async () => {
      firstRefresh.resolve(sampleUser);
      await firstRefresh.promise;
    });

    expect(screen.getByTestId("auth-user")).toHaveTextContent(secondUser.email);
    expect(screen.getByTestId("auth-status")).toHaveTextContent(
      "authenticated"
    );
  });

  it("4. does not authenticate when login fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, "getCurrentUser").mockRejectedValue(
      new ApiError(401, { code: "UNAUTHORIZED", message: "Not authenticated." })
    );
    vi.spyOn(authApi, "loginRequest").mockRejectedValue(
      new ApiError(401, {
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password.",
      })
    );

    render(
      <AuthProvider>
        <AuthInspector />
      </AuthProvider>
    );

    await waitFor(() =>
      expect(screen.getByTestId("auth-status")).toHaveTextContent(
        "unauthenticated"
      )
    );

    await user.click(screen.getByRole("button", { name: "Trigger login" }));

    await waitFor(() =>
      expect(screen.getByTestId("auth-status")).toHaveTextContent(
        "unauthenticated"
      )
    );
    expect(screen.getByTestId("auth-user")).toHaveTextContent("none");
  });

  it("5. handles React StrictMode duplicate mount requests resolving out of order without stale state", async () => {
    const firstMountMe = createDeferred<AuthUser>();
    const secondMountMe = createDeferred<AuthUser>();

    const meSpy = vi
      .spyOn(authApi, "getCurrentUser")
      .mockReturnValueOnce(firstMountMe.promise)
      .mockReturnValueOnce(secondMountMe.promise);

    render(
      <StrictMode>
        <AuthProvider>
          <AuthInspector />
        </AuthProvider>
      </StrictMode>
    );

    expect(meSpy).toHaveBeenCalledTimes(2);

    await act(async () => {
      secondMountMe.resolve(secondUser);
      await secondMountMe.promise;
    });

    expect(screen.getByTestId("auth-user")).toHaveTextContent(secondUser.email);
    expect(screen.getByTestId("auth-status")).toHaveTextContent(
      "authenticated"
    );

    await act(async () => {
      firstMountMe.resolve(sampleUser);
      await firstMountMe.promise;
    });

    expect(screen.getByTestId("auth-user")).toHaveTextContent(secondUser.email);
    expect(screen.getByTestId("auth-status")).toHaveTextContent(
      "authenticated"
    );
  });
});
