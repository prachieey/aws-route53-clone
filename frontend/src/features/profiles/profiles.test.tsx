import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToastProvider } from "@/components/ui";
import { AuthProvider, type AuthUser } from "@/features/auth";
import * as authApi from "@/features/auth/auth-api";
import * as profilesApi from "./profiles-api";
import { ProfilesView, type DnsProfile } from "./index";

const sampleUser: AuthUser = {
  id: "u-1",
  email: "alice@example.com",
  full_name: "Alice Ops",
  created_at: "2026-01-01T00:00:00Z",
};

const sampleProfile: DnsProfile = {
  id: "PROF0000000001",
  owner_id: "u-1",
  name: "prod-profile",
  status: "COMPLETE",
  comment: "Shared profile",
  association_count: 1,
  associations: [
    {
      id: "assoc-1",
      profile_id: "PROF0000000001",
      resource_type: "VPC",
      resource_id: "vpc-0a1b2c3d",
      resource_name: "prod-vpc",
      created_at: "2026-01-01T00:00:00Z",
    },
  ],
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

describe("ProfilesView", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authApi, "getCurrentUser").mockResolvedValue(sampleUser);
  });

  it("lists profiles and adds/removes simulated resource associations", async () => {
    const user = userEvent.setup();
    vi.spyOn(profilesApi, "listProfiles").mockResolvedValue({
      items: [sampleProfile],
      total: 1,
      page: 1,
      page_size: 20,
      total_pages: 1,
    });
    const addSpy = vi
      .spyOn(profilesApi, "addProfileAssociation")
      .mockResolvedValue({
        id: "assoc-2",
        profile_id: "PROF0000000001",
        resource_type: "VPC",
        resource_id: "vpc-999",
        resource_name: "staging-vpc",
        created_at: "2026-01-01T00:00:00Z",
      });
    const removeSpy = vi
      .spyOn(profilesApi, "removeProfileAssociation")
      .mockResolvedValue(undefined);

    render(
      <ToastProvider>
        <AuthProvider>
          <ProfilesView />
        </AuthProvider>
      </ToastProvider>
    );

    expect(await screen.findByText("prod-profile")).toBeInTheDocument();

    // Open associations modal
    await user.click(
      screen.getByRole("button", { name: "Manage associations for prod-profile" })
    );
    const dialog = screen.getByRole("dialog", { name: "prod-profile" });
    expect(within(dialog).getByText("prod-vpc")).toBeInTheDocument();

    // Add association
    await user.type(within(dialog).getByLabelText("Resource ID"), "vpc-999");
    await user.click(within(dialog).getByRole("button", { name: "Associate" }));
    await waitFor(() => expect(addSpy).toHaveBeenCalledTimes(1));

    // Remove existing association
    await user.click(
      within(dialog).getByRole("button", { name: "Remove vpc-0a1b2c3d" })
    );
    await waitFor(() =>
      expect(removeSpy).toHaveBeenCalledWith("PROF0000000001", "assoc-1")
    );
  });
});
