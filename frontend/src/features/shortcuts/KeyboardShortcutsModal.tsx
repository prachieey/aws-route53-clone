"use client";

import { Fragment } from "react";
import { Button, Modal } from "@/components/ui";
import {
  KEYBOARD_SHORTCUTS,
  SHORTCUT_CATEGORIES,
} from "./shortcuts-config";

export interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function KeyboardShortcutsModal({
  isOpen,
  onClose,
}: KeyboardShortcutsModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Keyboard shortcuts"
      description="Navigate the Route 53 console and trigger common actions quickly from your keyboard."
      size="lg"
      footer={
        <Button type="button" variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {SHORTCUT_CATEGORIES.map((category) => {
          const items = KEYBOARD_SHORTCUTS.filter(
            (shortcut) => shortcut.category === category
          );
          return (
            <div
              key={category}
              className="rounded-[4px] border border-[#eaeded] bg-[#fafafa] p-3.5"
            >
              <h3 className="mb-2.5 text-[12px] font-bold tracking-wide text-[#545b64] uppercase">
                {category}
              </h3>
              <ul className="space-y-2">
                {items.map((shortcut) => (
                  <li
                    key={shortcut.id}
                    className="flex items-center justify-between gap-3 text-[13px]"
                  >
                    <span className="text-[#16191f]">
                      {shortcut.description}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1">
                      {shortcut.keys.map((keyLabel, idx) => (
                        <Fragment key={`${shortcut.id}-${keyLabel}-${idx}`}>
                          {idx > 0 ? (
                            <span className="text-[11px] text-[#545b64]">
                              {shortcut.keys[0] === "g" ? "then" : "+"}
                            </span>
                          ) : null}
                          <kbd className="inline-flex min-w-[24px] items-center justify-center rounded-[3px] border border-[#d5dbdb] bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#16191f] shadow-2xs">
                            {keyLabel}
                          </kbd>
                        </Fragment>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-[12px] text-[#545b64]">
        Shortcuts are automatically paused while typing in form inputs or when a
        dialog is open.
      </p>
    </Modal>
  );
}
