export const MULTI_SESSION_STORAGE_KEY = "route53_multi_session";
export const TAB_SLOT_STORAGE_KEY = "route53_tab_session_slot";
export const MULTI_SESSION_CHANGE_EVENT = "route53:multi-session-change";
export const SESSION_SLOT_HEADER_NAME = "X-Session-Slot";

const VALID_SLOT_REGEX = /^[a-zA-Z0-9_-]{4,24}$/;

export function isMultiSessionEnabled(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function setMultiSessionEnabled(enabled: boolean): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(
      MULTI_SESSION_STORAGE_KEY,
      enabled ? "true" : "false"
    );
  } catch {
    // Ignore storage errors in restricted environments
  }
  if (enabled) {
    getOrCreateTabSessionSlot();
  }
  window.dispatchEvent(
    new CustomEvent(MULTI_SESSION_CHANGE_EVENT, { detail: { enabled } })
  );
}

function generateSlotId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
      ""
    );
    return `t_${hex}`;
  }
  return `t_${Math.random().toString(16).slice(2, 14).padEnd(12, "0")}`;
}

export function getOrCreateTabSessionSlot(): string {
  if (typeof window === "undefined") {
    return "";
  }
  try {
    const existing = window.sessionStorage.getItem(TAB_SLOT_STORAGE_KEY);
    if (existing && VALID_SLOT_REGEX.test(existing)) {
      return existing;
    }
    const created = generateSlotId();
    window.sessionStorage.setItem(TAB_SLOT_STORAGE_KEY, created);
    return created;
  } catch {
    return "";
  }
}

export function getActiveSessionSlotHeader(): Record<string, string> {
  if (!isMultiSessionEnabled()) {
    return {};
  }
  const slot = getOrCreateTabSessionSlot();
  if (!slot) {
    return {};
  }
  return { [SESSION_SLOT_HEADER_NAME]: slot };
}
