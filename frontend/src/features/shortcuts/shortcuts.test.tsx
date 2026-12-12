import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@/features/theme";
import {
  KeyboardShortcutsModal,
  SHORTCUT_EVENTS,
  useGlobalShortcuts,
} from "./index";

const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

function ShortcutsHarness() {
  const [open, setOpen] = useState(false);
  useGlobalShortcuts({
    isShortcutsModalOpen: open,
    onToggleShortcutsModal: () => setOpen((prev) => !prev),
  });

  return (
    <div>
      <input
        id="hosted-zones-search"
        aria-label="Search hosted zones"
        type="search"
      />
      <input data-global-search="true" aria-label="Global search" type="text" />
      <KeyboardShortcutsModal isOpen={open} onClose={() => setOpen(false)} />
    </div>
  );
}

describe("Keyboard shortcuts", () => {
  beforeEach(() => {
    mockPush.mockReset();
    window.localStorage.clear();
    document.documentElement.classList.remove("dark");
  });

  it("opens help modal on '?' and closes on Escape", () => {
    render(
      <ThemeProvider>
        <ShortcutsHarness />
      </ThemeProvider>
    );

    expect(
      screen.queryByRole("dialog", { name: "Keyboard shortcuts" })
    ).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: "?" });
    expect(
      screen.getByRole("dialog", { name: "Keyboard shortcuts" })
    ).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: "Keyboard shortcuts" })
    ).not.toBeInTheDocument();
  });

  it("navigates with g+h and g+d chords and focuses search on '/'", () => {
    render(
      <ThemeProvider>
        <ShortcutsHarness />
      </ThemeProvider>
    );

    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "h" });
    expect(mockPush).toHaveBeenCalledWith("/hosted-zones");

    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "d" });
    expect(mockPush).toHaveBeenCalledWith("/");

    fireEvent.keyDown(window, { key: "/" });
    expect(document.activeElement).toBe(
      screen.getByLabelText("Search hosted zones")
    );
  });

  it("ignores single-key shortcuts while typing inside an input", () => {
    const createListener = vi.fn();
    window.addEventListener(SHORTCUT_EVENTS.CREATE, createListener);

    render(
      <ThemeProvider>
        <ShortcutsHarness />
      </ThemeProvider>
    );

    const searchInput = screen.getByLabelText("Search hosted zones");
    searchInput.focus();
    fireEvent.keyDown(searchInput, { key: "c" });
    expect(createListener).not.toHaveBeenCalled();

    searchInput.blur();
    fireEvent.keyDown(window, { key: "c" });
    expect(createListener).toHaveBeenCalledTimes(1);

    window.removeEventListener(SHORTCUT_EVENTS.CREATE, createListener);
  });
});
