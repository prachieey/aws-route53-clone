import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToastProvider } from "@/components/ui";
import { AuthProvider, type AuthUser } from "@/features/auth";
import * as authApi from "@/features/auth/auth-api";
import * as tpApi from "./traffic-policies-api";
import { TrafficPoliciesView, type TrafficPolicy } from "./index";

const sampleUser: AuthUser = {
  id: "u-1",
  email: "alice@example.com",
  full_name: "Alice Ops",
  created_at: "2026-01-01T00:00:00Z",
};

const samplePolicy: TrafficPolicy = {
  id: "TP000000000001",
  owner_id: "u-1",
  name: "api-weighted",
  routing_type: "weighted",
  version: 1,
  comment: "Blue/green API",
  endpoints: [{ target: "blue.example.com", weight: 80 }],
  associated_records: ["api.example.com (A)"],
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

function renderView() {
  return render(
    <ToastProvider>
      <AuthProvider>
        <TrafficPoliciesView />
      </AuthProvider>
    </ToastProvider>
  );
}

describe("TrafficPoliciesView", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authApi, "getCurrentUser").mockResolvedValue(sampleUser);
  });

  it("lists, creates, views detail, and deletes a traffic policy", async () => {
    const user = userEvent.setup();
    vi.spyOn(tpApi, "listTrafficPolicies")
      .mockResolvedValueOnce({
        items: [],
        total: 0,
        page: 1,
        page_size: 20,
        total_pages: 0,
      })
      .mockResolvedValue({
        items: [samplePolicy],
        total: 1,
        page: 1,
        page_size: 20,
        total_pages: 1,
      });
    const createSpy = vi
      .spyOn(tpApi, "createTrafficPolicy")
      .mockResolvedValue(samplePolicy);
    const deleteSpy = vi
      .spyOn(tpApi, "deleteTrafficPolicy")
      .mockResolvedValue(undefined);

    renderView();
    expect(await screen.findByText("No traffic policies yet")).toBeInTheDocument();

    // Open create modal & create
    const [createBtn] = screen.getAllByRole("button", {
      name: "Create traffic policy",
    });
    expect(createBtn).toBeDefined();
    await user.click(createBtn!);
    const dialog = screen.getByRole("dialog", { name: "Create traffic policy" });
    await user.type(within(dialog).getByLabelText(/Policy name/i), "api-weighted");
    await user.click(
      within(dialog).getByRole("button", { name: "Create traffic policy" })
    );

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("api-weighted")).toBeInTheDocument();

    // Open detail modal
    await user.click(screen.getByRole("button", { name: "api-weighted" }));
    const detailDialog = screen.getByRole("dialog", { name: "api-weighted" });
    expect(within(detailDialog).getByText("TP000000000001")).toBeInTheDocument();
    await user.click(within(detailDialog).getByRole("button", { name: "Close" }));

    // Delete policy
    await user.click(screen.getByRole("button", { name: "Delete api-weighted" }));
    const confirm = screen.getByRole("dialog", { name: "Delete traffic policy" });
    await user.click(
      within(confirm).getByRole("button", { name: "Delete traffic policy" })
    );
    await waitFor(() => expect(deleteSpy).toHaveBeenCalledWith("TP000000000001"));
  });
});
