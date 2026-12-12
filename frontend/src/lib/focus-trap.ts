"use client";

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "details > summary:first-of-type",
  "audio[controls]",
  "video[controls]",
  "iframe",
  "object",
  "embed",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

const FORM_CONTROL_TAGS = new Set([
  "BUTTON",
  "INPUT",
  "SELECT",
  "TEXTAREA",
  "FIELDSET",
]);

function isFirstDetailsSummary(
  element: HTMLElement,
  details: HTMLElement
): boolean {
  if (element.tagName !== "SUMMARY" || details.tagName !== "DETAILS") {
    return false;
  }
  const firstSummary = Array.from(details.children).find(
    (child) => child.tagName === "SUMMARY"
  );
  return firstSummary === element;
}

function isNativelyFocusable(element: HTMLElement): boolean {
  const tag = element.tagName;
  if (tag === "A" || tag === "AREA") {
    return element.hasAttribute("href");
  }
  if (tag === "INPUT") {
    return element.getAttribute("type")?.toLowerCase() !== "hidden";
  }
  if (
    tag === "BUTTON" ||
    tag === "SELECT" ||
    tag === "TEXTAREA" ||
    tag === "IFRAME" ||
    tag === "OBJECT" ||
    tag === "EMBED"
  ) {
    return true;
  }
  if (tag === "AUDIO" || tag === "VIDEO") {
    return element.hasAttribute("controls");
  }
  if (tag === "SUMMARY") {
    return (
      element.parentElement !== null &&
      isFirstDetailsSummary(element, element.parentElement)
    );
  }
  const contentEditable = element.getAttribute("contenteditable");
  if (contentEditable !== null && contentEditable.toLowerCase() !== "false") {
    return true;
  }
  return false;
}

function isDisabledByFieldset(element: HTMLElement): boolean {
  if (!FORM_CONTROL_TAGS.has(element.tagName)) {
    return false;
  }

  let current: HTMLElement | null = element.parentElement;
  while (current) {
    if (current.tagName === "FIELDSET" && current.hasAttribute("disabled")) {
      const firstLegend = Array.from(current.children).find(
        (child) => child.tagName === "LEGEND"
      );
      if (!firstLegend || !firstLegend.contains(element)) {
        return true;
      }
    }
    current = current.parentElement;
  }

  return false;
}

function isHiddenOrInert(element: HTMLElement): boolean {
  let effectiveVisibility: "visible" | "hidden" | "collapse" | null = null;
  let current: HTMLElement | null = element;

  while (current) {
    if (
      current.hidden ||
      current.getAttribute("aria-hidden") === "true" ||
      current.hasAttribute("inert")
    ) {
      return true;
    }

    const parent: HTMLElement | null = current.parentElement;
    if (
      parent &&
      parent.tagName === "DETAILS" &&
      !parent.hasAttribute("open") &&
      !isFirstDetailsSummary(current, parent)
    ) {
      return true;
    }

    const computed =
      typeof window !== "undefined" ? window.getComputedStyle(current) : null;
    const display = current.style.display || computed?.display || "";
    if (display === "none") {
      return true;
    }

    if (effectiveVisibility === null) {
      const visibility = current.style.visibility || computed?.visibility || "";
      if (
        visibility === "hidden" ||
        visibility === "collapse" ||
        visibility === "visible"
      ) {
        effectiveVisibility = visibility;
      }
    }

    current = parent;
  }

  return effectiveVisibility === "hidden" || effectiveVisibility === "collapse";
}

export function isElementFocusable(element: HTMLElement): boolean {
  if (!element.isConnected) {
    return false;
  }
  if (element.hasAttribute("disabled")) {
    return false;
  }

  const rawTabIndex = element.getAttribute("tabindex");
  if (rawTabIndex !== null) {
    const parsedTabIndex = Number.parseInt(rawTabIndex, 10);
    if (Number.isNaN(parsedTabIndex) || parsedTabIndex < 0) {
      return false;
    }
  } else if (!isNativelyFocusable(element)) {
    return false;
  }

  if (isDisabledByFieldset(element)) {
    return false;
  }
  if (isHiddenOrInert(element)) {
    return false;
  }
  return true;
}

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  );
  return candidates.filter((element) => isElementFocusable(element));
}

interface FocusTrapEntry {
  id: symbol;
  container: HTMLElement;
  onCloseRef: RefObject<() => void>;
}

const activeTrapStack: FocusTrapEntry[] = [];
let isRedirectingFocus = false;

function getTopTrap(): FocusTrapEntry | undefined {
  return activeTrapStack[activeTrapStack.length - 1];
}

function focusTrapContainer(container: HTMLElement): void {
  const focusables = getFocusableElements(container);
  const target = focusables[0] ?? container;
  target.focus();
}

function handleDocumentKeyDown(event: KeyboardEvent): void {
  const top = getTopTrap();
  if (!top) {
    return;
  }

  if (event.key === "Escape") {
    event.preventDefault();
    top.onCloseRef.current();
    return;
  }

  if (event.key !== "Tab") {
    return;
  }

  const focusables = getFocusableElements(top.container);
  if (focusables.length === 0) {
    event.preventDefault();
    top.container.focus();
    return;
  }

  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (!first || !last) {
    event.preventDefault();
    top.container.focus();
    return;
  }

  const active =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;

  if (!active || !top.container.contains(active)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }

  if (event.shiftKey) {
    if (active === first || active === top.container) {
      event.preventDefault();
      last.focus();
    }
  } else if (active === last) {
    event.preventDefault();
    first.focus();
  }
}

function handleDocumentFocusIn(event: FocusEvent): void {
  if (isRedirectingFocus) {
    return;
  }

  const top = getTopTrap();
  if (!top) {
    return;
  }

  if (event.target instanceof Node && !top.container.contains(event.target)) {
    isRedirectingFocus = true;
    try {
      focusTrapContainer(top.container);
    } finally {
      isRedirectingFocus = false;
    }
  }
}

function registerFocusTrap(entry: FocusTrapEntry): void {
  if (activeTrapStack.length === 0) {
    document.addEventListener("keydown", handleDocumentKeyDown);
    document.addEventListener("focusin", handleDocumentFocusIn);
  }
  activeTrapStack.push(entry);
}

function unregisterFocusTrap(id: symbol): { wasTop: boolean } {
  const index = activeTrapStack.findIndex((entry) => entry.id === id);
  if (index === -1) {
    return { wasTop: false };
  }

  const wasTop = index === activeTrapStack.length - 1;
  activeTrapStack.splice(index, 1);

  if (activeTrapStack.length === 0) {
    document.removeEventListener("keydown", handleDocumentKeyDown);
    document.removeEventListener("focusin", handleDocumentFocusIn);
  }

  return { wasTop };
}

/**
 * Traps keyboard focus inside `containerRef` while `isOpen` is true, handles
 * Escape dismissal, coordinates stacked overlays so only the topmost trap
 * controls focus, and restores focus to the triggering element on close.
 */
export function useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  isOpen: boolean,
  onClose: () => void
): void {
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const container = containerRef.current;
    if (!container) {
      return;
    }

    const previousActive =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const trapId = Symbol("focus-trap");
    registerFocusTrap({ id: trapId, container, onCloseRef });

    isRedirectingFocus = true;
    try {
      focusTrapContainer(container);
    } finally {
      isRedirectingFocus = false;
    }

    return () => {
      const { wasTop } = unregisterFocusTrap(trapId);
      if (!wasTop) {
        return;
      }

      const nextTop = getTopTrap();
      isRedirectingFocus = true;
      try {
        if (nextTop) {
          if (
            previousActive &&
            previousActive.isConnected &&
            nextTop.container.contains(previousActive) &&
            (previousActive === nextTop.container ||
              isElementFocusable(previousActive))
          ) {
            previousActive.focus();
          } else {
            focusTrapContainer(nextTop.container);
          }
        } else if (
          previousActive &&
          previousActive.isConnected &&
          isElementFocusable(previousActive)
        ) {
          previousActive.focus();
        }
      } finally {
        isRedirectingFocus = false;
      }
    };
  }, [isOpen, containerRef]);
}
