import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthProvider } from "@/features/auth";
import * as authApi from "@/features/auth/auth-api";
import * as hostedZonesApi from "@/features/hosted-zones/hosted-zones-api";
import * as healthChecksApi from "@/features/health-checks/health-checks-api";
import * as profilesApi from "@/features/profiles/profiles-api";
import * as resolverApi from "@/features/resolver/resolver-api";
import * as trafficPoliciesApi from "@/features/traffic-policies/traffic-policies-api";
import DashboardPage from "./page";

const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
  }),
  usePathname: () => "/",
}));

describe("DashboardPage Get Started radio label accessibility", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockPush.mockReset();
    vi.spyOn(authApi, "getCurrentUser").mockResolvedValue({
      id: "user-1",
      email: "admin@route53.local",
      full_name: "Route 53 Admin",
      created_at: "2026-01-01T00:00:00Z",
    });
    vi.spyOn(hostedZonesApi, "listHostedZones").mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 50,
      total_pages: 0,
    });
    vi.spyOn(trafficPoliciesApi, "listTrafficPolicies").mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 1,
      total_pages: 0,
    });
    vi.spyOn(healthChecksApi, "getHealthChecksSummary").mockResolvedValue({
      total: 0,
      healthy: 0,
      unhealthy: 0,
      impaired: 0,
    });
    vi.spyOn(resolverApi, "listResolverEndpoints").mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 1,
      total_pages: 0,
    });
    vi.spyOn(resolverApi, "listResolverRules").mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 1,
      total_pages: 0,
    });
    vi.spyOn(profilesApi, "listProfiles").mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 1,
      total_pages: 0,
    });
  });

  it("uses conforming phrasing markup inside Get Started radio labels and preserves selection", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <AuthProvider>
        <DashboardPage />
      </AuthProvider>
    );

    const hostedZoneRadio = await screen.findByRole("radio", {
      name: /Create hosted zone/i,
    });
    const recordsRadio = screen.getByRole("radio", {
      name: /Manage DNS resource record sets/i,
    });
    const monitoringRadio = screen.getByRole("radio", {
      name: /Explore Route 53 availability monitoring/i,
    });

    expect(hostedZoneRadio).toBeChecked();
    expect(recordsRadio).not.toBeChecked();
    expect(monitoringRadio).not.toBeChecked();

    // Ensure no nonconforming block elements (div/p) exist inside any <label>
    const labels = container.querySelectorAll("label");
    expect(labels.length).toBe(3);
    labels.forEach((label) => {
      expect(label.querySelector("div, p")).toBeNull();
    });

    await user.click(monitoringRadio);
    expect(monitoringRadio).toBeChecked();
    expect(hostedZoneRadio).not.toBeChecked();

    await user.click(screen.getByRole("button", { name: "Get started" }));
    expect(mockPush).toHaveBeenCalledWith("/health-checks");
  });
});
