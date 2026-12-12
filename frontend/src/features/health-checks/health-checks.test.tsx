import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToastProvider } from "@/components/ui";
import { AuthProvider, type AuthUser } from "@/features/auth";
import * as authApi from "@/features/auth/auth-api";
import * as hcApi from "./health-checks-api";
import { HealthChecksView, type HealthCheck } from "./index";

const sampleUser: AuthUser = {
  id: "u-1",
  email: "alice@example.com",
  full_name: "Alice Ops",
  created_at: "2026-01-01T00:00:00Z",
};

const sampleCheck: HealthCheck = {
  id: "HC000000000001",
  owner_id: "u-1",
  name: "api-hc",
  protocol: "HTTPS",
  endpoint: "api.example.com",
  port: 443,
  path: "/health",
  interval_seconds: 30,
  failure_threshold: 3,
  status: "healthy",
  last_checked_at: "2026-01-01T00:00:00Z",
  comment: "Primary check",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

describe("HealthChecksView", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authApi, "getCurrentUser").mockResolvedValue(sampleUser);
  });

  it("renders summary dashboard, creates health check, and toggles simulated status", async () => {
    const user = userEvent.setup();
    vi.spyOn(hcApi, "listHealthChecks").mockResolvedValue({
      items: [sampleCheck],
      total: 1,
      page: 1,
      page_size: 20,
      total_pages: 1,
    });
    vi.spyOn(hcApi, "getHealthChecksSummary").mockResolvedValue({
      total: 1,
      healthy: 1,
      unhealthy: 0,
      impaired: 0,
    });
    const updateSpy = vi
      .spyOn(hcApi, "updateHealthCheck")
      .mockResolvedValue({ ...sampleCheck, status: "unhealthy" });
    const createSpy = vi
      .spyOn(hcApi, "createHealthCheck")
      .mockResolvedValue(sampleCheck);

    render(
      <ToastProvider>
        <AuthProvider>
          <HealthChecksView />
        </AuthProvider>
      </ToastProvider>
    );

    expect(await screen.findByText("api-hc")).toBeInTheDocument();
    expect(screen.getByText("Total health checks")).toBeInTheDocument();

    // Toggle simulated status
    await user.click(
      screen.getByRole("button", { name: "Toggle status for api-hc" })
    );
    await waitFor(() =>
      expect(updateSpy).toHaveBeenCalledWith("HC000000000001", {
        status: "unhealthy",
      })
    );

    // Create modal
    await user.click(screen.getByRole("button", { name: "Create health check" }));
    const dialog = screen.getByRole("dialog", { name: "Create health check" });
    await user.type(within(dialog).getByLabelText(/^Name/i), "web-hc");
    await user.type(within(dialog).getByLabelText(/Endpoint/i), "web.example.com");
    await user.click(
      within(dialog).getByRole("button", { name: "Create health check" })
    );
    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
  });
});
