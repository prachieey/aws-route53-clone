import { useState } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  TablePreferencesModal,
  usePersistedTablePreferences,
  type TableColumnPreferenceOption,
  type TablePreferencesValue,
} from "./TablePreferencesModal";

const STORAGE_KEY = "test_table_prefs";

const COLUMN_OPTIONS: readonly TableColumnPreferenceOption[] = [
  { key: "name", label: "Domain name", alwaysVisible: true },
  { key: "zone_type", label: "Type" },
  { key: "created_at", label: "Created" },
];

const DEFAULTS: TablePreferencesValue = {
  pageSize: 20,
  density: "comfortable",
  wrapLines: true,
  visibleColumns: ["name", "zone_type", "created_at"],
};

function PreferencesHarness() {
  const [open, setOpen] = useState(false);
  const { preferences, setPreferences } = usePersistedTablePreferences(
    STORAGE_KEY,
    DEFAULTS,
    ["name", "zone_type", "created_at"]
  );

  return (
    <div>
      <span data-testid="prefs-summary">
        {`${preferences.pageSize}|${preferences.density}|${preferences.wrapLines}|${preferences.visibleColumns.join(",")}`}
      </span>
      <button type="button" onClick={() => setOpen(true)}>
        Open preferences
      </button>
      <TablePreferencesModal
        isOpen={open}
        onClose={() => setOpen(false)}
        resourceLabel="hosted zones"
        columnOptions={COLUMN_OPTIONS}
        value={preferences}
        defaultValue={DEFAULTS}
        onConfirm={setPreferences}
      />
    </div>
  );
}

describe("TablePreferencesModal & usePersistedTablePreferences", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("persists density, page size, and visible columns across remounts and supports Reset to defaults", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<PreferencesHarness />);

    expect(screen.getByTestId("prefs-summary")).toHaveTextContent(
      "20|comfortable|true|name,zone_type,created_at"
    );

    await user.click(screen.getByRole("button", { name: "Open preferences" }));
    const resetBtn = screen.getByRole("button", { name: "Reset to defaults" });
    expect(resetBtn).toBeDisabled();

    await user.click(screen.getByLabelText("10 hosted zones"));
    await user.click(screen.getByLabelText("Compact"));
    await user.click(screen.getByLabelText("Created"));
    await user.click(screen.getByRole("button", { name: "Confirm" }));

    expect(screen.getByTestId("prefs-summary")).toHaveTextContent(
      "10|compact|true|name,zone_type"
    );

    // Remount to verify localStorage persistence
    unmount();
    render(<PreferencesHarness />);
    expect(screen.getByTestId("prefs-summary")).toHaveTextContent(
      "10|compact|true|name,zone_type"
    );

    // Reset to defaults
    await user.click(screen.getByRole("button", { name: "Open preferences" }));
    const enabledResetBtn = screen.getByRole("button", {
      name: "Reset to defaults",
    });
    expect(enabledResetBtn).toBeEnabled();
    await user.click(enabledResetBtn);

    expect(screen.getByTestId("prefs-summary")).toHaveTextContent(
      "20|comfortable|true|name,zone_type,created_at"
    );
  });
});
