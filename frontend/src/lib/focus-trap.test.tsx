import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFocusableElements, useFocusTrap } from "./focus-trap";

interface OverlayProps {
  title: string;
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

function TestOverlay({ title, isOpen, onClose, children }: OverlayProps) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, isOpen, onClose);

  if (!isOpen) {
    return null;
  }

  return (
    <div ref={ref} role="dialog" aria-label={title} tabIndex={-1}>
      {children}
    </div>
  );
}

describe("getFocusableElements", () => {
  it("excludes controls hidden by ancestors or disabled fieldsets while allowing first-legend controls", () => {
    const { container } = render(
      <div>
        <button type="button">Visible first</button>

        <div hidden>
          <button type="button">In hidden ancestor</button>
        </div>

        <div aria-hidden="true">
          <button type="button">In aria-hidden ancestor</button>
        </div>

        <div style={{ display: "none" }}>
          <button type="button">In display-none ancestor</button>
        </div>

        <div style={{ visibility: "hidden" }}>
          <button type="button">In visibility-hidden ancestor</button>
        </div>

        <fieldset disabled>
          <legend>
            <button type="button">In first legend</button>
          </legend>
          <legend>
            <button type="button">In second legend</button>
          </legend>
          <button type="button">In disabled fieldset</button>
          <input aria-label="Disabled fieldset input" />
        </fieldset>

        <button type="button" disabled>
          Directly disabled
        </button>

        <button type="button">Visible last</button>
      </div>
    );

    const focusables = getFocusableElements(container);
    const labels = focusables.map((el) => el.textContent?.trim());

    expect(labels).toEqual([
      "Visible first",
      "In first legend",
      "Visible last",
    ]);
  });

  it("wraps Tab and Shift+Tab across only valid focusable elements and never focuses excluded ones", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <TestOverlay title="Mixed overlay" isOpen onClose={onClose}>
        <div hidden>
          <button type="button">Hidden start</button>
        </div>
        <button type="button">First valid</button>
        <fieldset disabled>
          <button type="button">Disabled fieldset btn</button>
        </fieldset>
        <div style={{ display: "none" }}>
          <button type="button">CSS hidden btn</button>
        </div>
        <button type="button">Last valid</button>
        <div aria-hidden="true">
          <button type="button">Aria-hidden end</button>
        </div>
      </TestOverlay>
    );

    const firstValid = screen.getByRole("button", { name: "First valid" });
    const lastValid = screen.getByRole("button", { name: "Last valid" });
    const hiddenStart = screen.getByRole("button", {
      name: "Hidden start",
      hidden: true,
    });
    const focusSpy = vi.spyOn(hiddenStart, "focus");

    expect(firstValid).toHaveFocus();

    await user.tab();
    expect(lastValid).toHaveFocus();

    await user.tab();
    expect(firstValid).toHaveFocus();

    await user.tab({ shift: true });
    expect(lastValid).toHaveFocus();

    expect(focusSpy).not.toHaveBeenCalled();
  });

  it("supports native <summary>, <audio controls>, and <video controls> while excluding non-focusable or hidden variants", () => {
    const { container } = render(
      <div>
        <details>
          <summary>First summary</summary>
          <summary>Second summary</summary>
          <button type="button">Inside closed details</button>
        </details>
        <summary>Standalone summary</summary>
        <audio controls data-testid="audio-controls" />
        <audio data-testid="audio-no-controls" />
        <video controls data-testid="video-controls" />
        <video data-testid="video-no-controls" />
        <div hidden>
          <audio controls data-testid="hidden-audio" />
          <details>
            <summary>Hidden summary</summary>
          </details>
        </div>
      </div>
    );

    const focusables = getFocusableElements(container);
    expect(focusables).toHaveLength(3);
    expect(focusables[0]?.textContent?.trim()).toBe("First summary");
    expect(focusables[1]).toBe(screen.getByTestId("audio-controls"));
    expect(focusables[2]).toBe(screen.getByTestId("video-controls"));
  });

  it("focuses <summary> in a summary-only dialog and wraps Tab/Shift+Tab across summary, audio, and video controls", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    const { unmount } = render(
      <TestOverlay title="Summary dialog" isOpen onClose={onClose}>
        <details>
          <summary>More information</summary>
          <p>Extra details</p>
        </details>
      </TestOverlay>
    );

    const summary = screen.getByText("More information");
    const summaryFocusSpy = vi.spyOn(summary, "focus");
    // In JSDOM, verify the trap directed initial focus to <summary> rather than the dialog container
    const dialog = screen.getByRole("dialog", { name: "Summary dialog" });
    expect(dialog).not.toHaveFocus();
    expect(getFocusableElements(dialog)).toEqual([summary]);

    // Tabbing in a single-summary dialog keeps focus targeted at summary
    await user.tab();
    expect(summaryFocusSpy).toHaveBeenCalled();

    unmount();

    // Multi-element dialog with summary, audio[controls], video[controls]
    render(
      <TestOverlay title="Media dialog" isOpen onClose={onClose}>
        <details>
          <summary>Transcript</summary>
          <p>Text</p>
        </details>
        <audio controls data-testid="dialog-audio" />
        <video controls data-testid="dialog-video" />
      </TestOverlay>
    );

    const mediaDialog = screen.getByRole("dialog", { name: "Media dialog" });
    const transcriptSummary = screen.getByText("Transcript");
    const audioEl = screen.getByTestId("dialog-audio");
    const videoEl = screen.getByTestId("dialog-video");

    expect(getFocusableElements(mediaDialog)).toEqual([
      transcriptSummary,
      audioEl,
      videoEl,
    ]);

    const audioFocusSpy = vi.spyOn(audioEl, "focus");
    const videoFocusSpy = vi.spyOn(videoEl, "focus");
    const transcriptFocusSpy = vi.spyOn(transcriptSummary, "focus");

    // Simulate activeElement at first element -> Shift+Tab wraps to last (<video controls>)
    Object.defineProperty(document, "activeElement", {
      configurable: true,
      get: () => transcriptSummary,
    });
    await user.tab({ shift: true });
    expect(videoFocusSpy).toHaveBeenCalled();

    // Simulate activeElement at last element -> Tab wraps to first (<summary>)
    Object.defineProperty(document, "activeElement", {
      configurable: true,
      get: () => videoEl,
    });
    await user.tab();
    expect(transcriptFocusSpy).toHaveBeenCalled();

    // Clean up activeElement override
    Reflect.deleteProperty(document, "activeElement");
    expect(audioFocusSpy).not.toHaveBeenCalled();
  });
});

describe("useFocusTrap simultaneous overlay coordination", () => {
  it("coordinates two open overlays, prevents focus fighting/recursion, and restores containment when upper closes", async () => {
    const user = userEvent.setup();

    function StackedHarness() {
      const [lowerOpen, setLowerOpen] = useState(false);
      const [upperOpen, setUpperOpen] = useState(false);

      return (
        <div>
          <button type="button" onClick={() => setLowerOpen(true)}>
            Open lower
          </button>

          <TestOverlay
            title="Lower overlay"
            isOpen={lowerOpen}
            onClose={() => setLowerOpen(false)}
          >
            <button type="button" onClick={() => setUpperOpen(true)}>
              Open upper
            </button>
            <button type="button" onClick={() => setLowerOpen(false)}>
              Close lower
            </button>
          </TestOverlay>

          <TestOverlay
            title="Upper overlay"
            isOpen={upperOpen}
            onClose={() => setUpperOpen(false)}
          >
            <button type="button">Upper action</button>
            <button type="button" onClick={() => setUpperOpen(false)}>
              Close upper
            </button>
          </TestOverlay>
        </div>
      );
    }

    render(<StackedHarness />);

    const openLowerBtn = screen.getByRole("button", { name: "Open lower" });
    await user.click(openLowerBtn);

    const openUpperBtn = screen.getByRole("button", { name: "Open upper" });
    const closeLowerBtn = screen.getByRole("button", { name: "Close lower" });
    expect(openUpperBtn).toHaveFocus();

    await user.click(openUpperBtn);

    const upperActionBtn = screen.getByRole("button", { name: "Upper action" });
    const closeUpperBtn = screen.getByRole("button", { name: "Close upper" });
    expect(upperActionBtn).toHaveFocus();

    // Count focusin events when trying to focus inside the lower overlay
    let focusInCount = 0;
    const onFocusIn = () => {
      focusInCount += 1;
    };
    document.addEventListener("focusin", onFocusIn);

    try {
      closeLowerBtn.focus();
      expect(upperActionBtn).toHaveFocus();
      // Only the attempted focus + single redirect back to upper (no recursive loop)
      expect(focusInCount).toBeLessThanOrEqual(2);
    } finally {
      document.removeEventListener("focusin", onFocusIn);
    }

    // Tab stays strictly inside upper overlay
    await user.tab();
    expect(closeUpperBtn).toHaveFocus();
    await user.tab();
    expect(upperActionBtn).toHaveFocus();

    // Escape closes ONLY the topmost overlay and restores focus to trigger inside lower overlay
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Upper overlay" })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("dialog", { name: "Lower overlay" })
    ).toBeInTheDocument();
    expect(openUpperBtn).toHaveFocus();

    // Lower overlay trap is reactivated: Tab wraps inside lower overlay
    await user.tab();
    expect(closeLowerBtn).toHaveFocus();
    await user.tab();
    expect(openUpperBtn).toHaveFocus();

    // Escape now closes lower overlay and restores focus to original page trigger
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Lower overlay" })
    ).not.toBeInTheDocument();
    expect(openLowerBtn).toHaveFocus();
  });

  it("unregisters cleanly when topmost overlay unmounts and handles rapid open/close cycles", async () => {
    const user = userEvent.setup();

    function UnmountHarness() {
      const [lowerOpen, setLowerOpen] = useState(true);
      const [mountUpper, setMountUpper] = useState(true);

      return (
        <div>
          <button type="button" onClick={() => setMountUpper((v) => !v)}>
            Toggle upper mount
          </button>

          <TestOverlay
            title="Base overlay"
            isOpen={lowerOpen}
            onClose={() => setLowerOpen(false)}
          >
            <button type="button">Base first</button>
            <button type="button">Base second</button>
          </TestOverlay>

          {mountUpper ? (
            <TestOverlay
              title="Mounted upper"
              isOpen
              onClose={() => setMountUpper(false)}
            >
              <button type="button" onClick={() => setMountUpper(false)}>
                Unmount upper
              </button>
            </TestOverlay>
          ) : null}
        </div>
      );
    }

    render(<UnmountHarness />);

    const unmountBtn = screen.getByRole("button", { name: "Unmount upper" });
    expect(unmountBtn).toHaveFocus();

    // Unmount upper overlay -> focus moves to base overlay
    await user.click(unmountBtn);
    const baseFirst = screen.getByRole("button", { name: "Base first" });
    const baseSecond = screen.getByRole("button", { name: "Base second" });
    expect(baseFirst).toHaveFocus();

    await user.tab();
    expect(baseSecond).toHaveFocus();
    await user.tab();
    expect(baseFirst).toHaveFocus();

    // Rapid open/close cycles of a fresh overlay do not leave stale registrations
    const toggleBtn = screen.getByRole("button", { name: "Toggle upper mount" });
    await user.click(toggleBtn);
    expect(
      screen.getByRole("button", { name: "Unmount upper" })
    ).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Mounted upper" })
    ).not.toBeInTheDocument();

    await user.click(toggleBtn);
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Mounted upper" })
    ).not.toBeInTheDocument();

    // Base overlay still closes cleanly on Escape
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Base overlay" })
    ).not.toBeInTheDocument();
  });
});
