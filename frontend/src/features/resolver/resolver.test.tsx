import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToastProvider } from "@/components/ui";
import { AuthProvider, type AuthUser } from "@/features/auth";
import * as authApi from "@/features/auth/auth-api";
import * as resolverApi from "./resolver-api";
import {
  ResolverView,
  type PaginatedResponse,
  type ResolverEndpoint,
  type ResolverRule,
} from "./index";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const sampleUser: AuthUser = {
  id: "u-1",
  email: "alice@example.com",
  full_name: "Alice Ops",
  created_at: "2026-01-01T00:00:00Z",
};

const sampleEndpoint: ResolverEndpoint = {
  id: "RSLV0000000001",
  owner_id: "u-1",
  name: "corp-outbound",
  direction: "OUTBOUND",
  vpc_id: "vpc-112233",
  ip_addresses: ["10.0.1.10"],
  status: "OPERATIONAL",
  comment: "",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const sampleRule: ResolverRule = {
  id: "RRUL0000000001",
  owner_id: "u-1",
  name: "corp-forward",
  domain_name: "corp.internal",
  rule_type: "FORWARD",
  resolver_endpoint_id: "RSLV0000000001",
  target_ips: ["10.20.0.53"],
  associated_vpcs: ["vpc-112233"],
  status: "COMPLETE",
  comment: "",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

describe("ResolverView", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authApi, "getCurrentUser").mockResolvedValue(sampleUser);
  });

  it("renders endpoints and rules tabs and supports creating a rule", async () => {
    const user = userEvent.setup();
    vi.spyOn(resolverApi, "listResolverEndpoints").mockResolvedValue({
      items: [sampleEndpoint],
      total: 1,
      page: 1,
      page_size: 20,
      total_pages: 1,
    });
    vi.spyOn(resolverApi, "listResolverRules").mockResolvedValue({
      items: [sampleRule],
      total: 1,
      page: 1,
      page_size: 20,
      total_pages: 1,
    });
    const createRuleSpy = vi
      .spyOn(resolverApi, "createResolverRule")
      .mockResolvedValue(sampleRule);

    render(
      <ToastProvider>
        <AuthProvider>
          <ResolverView />
        </AuthProvider>
      </ToastProvider>
    );

    expect(await screen.findByText("corp-outbound")).toBeInTheDocument();

    // Switch to Rules tab
    await user.click(
      screen.getByRole("tab", { name: /Rules & VPC associations/i })
    );
    expect(await screen.findByText("corp-forward")).toBeInTheDocument();

    // Create rule modal
    await user.click(screen.getByRole("button", { name: "Create rule" }));
    const dialog = screen.getByRole("dialog", { name: "Create resolver rule" });
    await user.type(within(dialog).getByLabelText(/Rule name/i), "new-rule");
    await user.type(
      within(dialog).getByLabelText(/Domain name/i),
      "svc.internal"
    );
    await user.click(within(dialog).getByRole("button", { name: "Create rule" }));
    await waitFor(() => expect(createRuleSpy).toHaveBeenCalledTimes(1));
  });

  it("ignores stale out-of-order responses for both endpoints and rules", async () => {
    const user = userEvent.setup();

    const staleEpReq = createDeferred<PaginatedResponse<ResolverEndpoint>>();
    const freshEpReq = createDeferred<PaginatedResponse<ResolverEndpoint>>();
    const staleRuleReq = createDeferred<PaginatedResponse<ResolverRule>>();
    const freshRuleReq = createDeferred<PaginatedResponse<ResolverRule>>();

    const staleEndpoint: ResolverEndpoint = {
      ...sampleEndpoint,
      id: "RSLV-STALE",
      name: "stale-inbound-ep",
      direction: "INBOUND",
    };
    const staleRule: ResolverRule = {
      ...sampleRule,
      id: "RRUL-STALE",
      name: "stale-system-rule",
      rule_type: "SYSTEM",
    };

    vi.spyOn(resolverApi, "listResolverEndpoints")
      .mockReturnValueOnce(staleEpReq.promise)
      .mockReturnValueOnce(freshEpReq.promise);
    vi.spyOn(resolverApi, "listResolverRules")
      .mockReturnValueOnce(staleRuleReq.promise)
      .mockReturnValueOnce(freshRuleReq.promise);

    render(
      <ToastProvider>
        <AuthProvider>
          <ResolverView />
        </AuthProvider>
      </ToastProvider>
    );

    // Trigger newer Endpoints filter request before initial request resolves
    await user.selectOptions(
      screen.getByLabelText("Direction filter"),
      "OUTBOUND"
    );

    // Resolve newer Endpoints request first
    await act(async () => {
      freshEpReq.resolve({
        items: [sampleEndpoint],
        total: 1,
        page: 1,
        page_size: 20,
        total_pages: 1,
      });
      await freshEpReq.promise;
    });

    expect(await screen.findByText("corp-outbound")).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: "Resolver endpoints (1)" })
    ).toBeInTheDocument();

    // Now resolve stale Endpoints request -> must NOT overwrite table or total
    await act(async () => {
      staleEpReq.resolve({
        items: [staleEndpoint, sampleEndpoint],
        total: 2,
        page: 1,
        page_size: 20,
        total_pages: 1,
      });
      await staleEpReq.promise;
    });

    expect(screen.getByText("corp-outbound")).toBeInTheDocument();
    expect(screen.queryByText("stale-inbound-ep")).not.toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: "Resolver endpoints (1)" })
    ).toBeInTheDocument();

    // Switch to Rules tab and trigger newer Rule type filter before initial resolves
    await user.click(
      screen.getByRole("tab", { name: /Rules & VPC associations/i })
    );
    await user.selectOptions(
      screen.getByLabelText("Rule type filter"),
      "FORWARD"
    );

    // Resolve newer Rules request first
    await act(async () => {
      freshRuleReq.resolve({
        items: [sampleRule],
        total: 1,
        page: 1,
        page_size: 20,
        total_pages: 1,
      });
      await freshRuleReq.promise;
    });

    expect(await screen.findByText("corp-forward")).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: "Rules & VPC associations (1)" })
    ).toBeInTheDocument();

    // Now resolve stale Rules request -> must NOT overwrite table or total
    await act(async () => {
      staleRuleReq.resolve({
        items: [staleRule, sampleRule],
        total: 2,
        page: 1,
        page_size: 20,
        total_pages: 1,
      });
      await staleRuleReq.promise;
    });

    expect(screen.getByText("corp-forward")).toBeInTheDocument();
    expect(screen.queryByText("stale-system-rule")).not.toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: "Rules & VPC associations (1)" })
    ).toBeInTheDocument();
  });
});
