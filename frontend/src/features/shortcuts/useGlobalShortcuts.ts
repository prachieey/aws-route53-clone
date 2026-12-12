"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "@/features/theme";
import { SHORTCUT_EVENTS } from "./shortcuts-config";

export interface UseGlobalShortcutsOptions {
  isShortcutsModalOpen: boolean;
  onToggleShortcutsModal: () => void;
}

const NAV_CHORD_ROUTES: Record<string, string> = {
  d: "/",
  h: "/hosted-zones",
  c: "/health-checks",
  t: "/traffic-policies",
  r: "/resolver",
  p: "/profiles",
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (target.isContentEditable) {
    return true;
  }
  return Boolean(target.closest("[contenteditable='true']"));
}

function hasOpenModal(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  return Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
}

export function useGlobalShortcuts({
  isShortcutsModalOpen,
  onToggleShortcutsModal,
}: UseGlobalShortcutsOptions): void {
  const router = useRouter();
  const { toggleTheme } = useTheme();
  const pendingChordRef = useRef<string | null>(null);
  const chordTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const clearChord = () => {
      pendingChordRef.current = null;
      if (chordTimerRef.current !== null) {
        clearTimeout(chordTimerRef.current);
        chordTimerRef.current = null;
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      // Alt+S focuses global AWS console search from anywhere
      if (
        event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        event.key.toLowerCase() === "s"
      ) {
        const globalSearch = document.querySelector<HTMLInputElement>(
          '[data-global-search="true"]'
        );
        if (globalSearch) {
          event.preventDefault();
          globalSearch.focus();
          globalSearch.select();
        }
        clearChord();
        return;
      }

      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      if (isEditableElement(event.target)) {
        return;
      }

      // '?' toggles the shortcuts modal even if it is already open
      if (event.key === "?") {
        if (!hasOpenModal() || isShortcutsModalOpen) {
          event.preventDefault();
          clearChord();
          onToggleShortcutsModal();
        }
        return;
      }

      // Pause all other shortcuts while a modal dialog is open
      if (hasOpenModal()) {
        clearChord();
        return;
      }

      // Shift+D toggles light/dark theme
      if (event.shiftKey && event.key.toLowerCase() === "d") {
        event.preventDefault();
        clearChord();
        toggleTheme();
        return;
      }

      const key = event.key.toLowerCase();

      // Handle second key of 'g' navigation chord
      if (pendingChordRef.current === "g") {
        clearChord();
        const route = NAV_CHORD_ROUTES[key];
        if (route) {
          event.preventDefault();
          router.push(route);
        }
        return;
      }

      if (key === "g" && !event.shiftKey) {
        pendingChordRef.current = "g";
        chordTimerRef.current = setTimeout(clearChord, 1000);
        return;
      }

      if (event.key === "/" && !event.shiftKey) {
        const searchInput =
          document.querySelector<HTMLInputElement>("#dns-records-search") ??
          document.querySelector<HTMLInputElement>("#hosted-zones-search") ??
          document.querySelector<HTMLInputElement>(
            '[data-shortcut-search="true"]'
          );
        if (searchInput) {
          event.preventDefault();
          searchInput.focus();
          searchInput.select();
        }
        return;
      }

      if (key === "c" && !event.shiftKey) {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent(SHORTCUT_EVENTS.CREATE));
        return;
      }

      if (key === "r" && !event.shiftKey) {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent(SHORTCUT_EVENTS.REFRESH));
        return;
      }

      if (key === "i" && !event.shiftKey) {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent(SHORTCUT_EVENTS.IMPORT_BIND));
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      clearChord();
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isShortcutsModalOpen, onToggleShortcutsModal, router, toggleTheme]);
}
