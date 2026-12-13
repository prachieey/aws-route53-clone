export const MULTI_SESSION_STORAGE_KEY = "route53_multi_session";
export const MULTI_SESSION_DISABLED_OVERRIDE_KEY =
  "route53_multi_session_disabled_override";
export const LEGACY_TAB_SLOT_STORAGE_KEY = "route53_tab_session_slot";
export const TAB_SLOT_STORAGE_KEY = "route53_tab_session_slot_v2";
export const MULTI_SESSION_CHANGE_EVENT = "route53:multi-session-change";
export const SESSION_SLOT_HEADER_NAME = "X-Session-Slot";

export type MultiSessionUnavailableReason = "crypto" | "storage" | null;

const VALID_CRYPTO_SLOT_REGEX = /^t_[0-9a-f]{12}$/;
const VALID_LEGACY_SLOT_REGEX = /^[a-zA-Z0-9_-]{4,24}$/;

let stalePreferenceBlocked = false;

type StoredPreferenceState = "enabled" | "disabled" | "unreadable";

function readStoredPreference(): StoredPreferenceState {
  if (typeof window === "undefined") {
    return "unreadable";
  }
  try {
    return window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY) === "true"
      ? "enabled"
      : "disabled";
  } catch {
    return "unreadable";
  }
}

function hasDurableDisabledOverride(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return (
      window.sessionStorage.getItem(MULTI_SESSION_DISABLED_OVERRIDE_KEY) ===
      "true"
    );
  } catch {
    return false;
  }
}

function setDurableDisabledOverride(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(MULTI_SESSION_DISABLED_OVERRIDE_KEY, "true");
  } catch {
    // Ignore storage errors if sessionStorage is also restricted
  }
}

function clearDurableDisabledOverride(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.removeItem(MULTI_SESSION_DISABLED_OVERRIDE_KEY);
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function isStalePreferenceBlocked(): boolean {
  return stalePreferenceBlocked || hasDurableDisabledOverride();
}

function hasValidPersistedPreference(): boolean {
  const state = readStoredPreference();
  if (state === "disabled") {
    stalePreferenceBlocked = false;
    clearDurableDisabledOverride();
    return false;
  }
  if (state === "unreadable") {
    return false;
  }
  return !isStalePreferenceBlocked();
}

function clearStaleMultiSessionPreference(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(MULTI_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors if removeItem is also blocked
  }
  const state = readStoredPreference();
  if (state === "disabled") {
    stalePreferenceBlocked = false;
    clearDurableDisabledOverride();
    return;
  }
  stalePreferenceBlocked = true;
  setDurableDisabledOverride();
}

function readExistingTabSessionSlot(): {
  slot: string;
  isLegacy: boolean;
  storageAvailable: boolean;
} {
  if (typeof window === "undefined") {
    return { slot: "", isLegacy: false, storageAvailable: false };
  }
  try {
    const storage = window.sessionStorage;
    if (!storage) {
      return { slot: "", isLegacy: false, storageAvailable: false };
    }
    const v2Slot = storage.getItem(TAB_SLOT_STORAGE_KEY);
    if (v2Slot && VALID_CRYPTO_SLOT_REGEX.test(v2Slot)) {
      return { slot: v2Slot, isLegacy: false, storageAvailable: true };
    }
    const legacySlot = storage.getItem(LEGACY_TAB_SLOT_STORAGE_KEY);
    if (legacySlot && VALID_LEGACY_SLOT_REGEX.test(legacySlot)) {
      return { slot: legacySlot, isLegacy: true, storageAvailable: true };
    }
    return { slot: "", isLegacy: false, storageAvailable: true };
  } catch {
    return { slot: "", isLegacy: false, storageAvailable: false };
  }
}

export function clearLegacyTabSessionSlot(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.removeItem(LEGACY_TAB_SLOT_STORAGE_KEY);
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function isMultiSessionSupported(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  return (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  );
}

export function getMultiSessionUnavailableReason(): MultiSessionUnavailableReason {
  if (typeof window === "undefined") {
    return null;
  }
  const existing = readExistingTabSessionSlot();
  if (!existing.storageAvailable) {
    return "storage";
  }
  if (readStoredPreference() === "unreadable") {
    return "storage";
  }
  if (hasValidPersistedPreference()) {
    if (existing.slot) {
      return null;
    }
    if (!isMultiSessionSupported()) {
      return "crypto";
    }
    return getOrCreateTabSessionSlot() ? null : "storage";
  }
  if (isStalePreferenceBlocked()) {
    return "storage";
  }
  return isMultiSessionSupported() ? null : "crypto";
}

export function isMultiSessionEnabled(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  if (!hasValidPersistedPreference()) {
    return false;
  }
  return Boolean(getOrCreateTabSessionSlot());
}

export function setMultiSessionEnabled(enabled: boolean): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  const existingBefore = readExistingTabSessionSlot();
  const wasEnabled =
    hasValidPersistedPreference() &&
    existingBefore.storageAvailable &&
    Boolean(existingBefore.slot);

  let createdNewV2Slot = false;

  if (enabled) {
    if (!existingBefore.storageAvailable) {
      clearStaleMultiSessionPreference();
      if (wasEnabled) {
        window.dispatchEvent(
          new CustomEvent(MULTI_SESSION_CHANGE_EVENT, {
            detail: { enabled: false },
          })
        );
      }
      return false;
    }

    if (!existingBefore.slot) {
      if (!isMultiSessionSupported()) {
        clearStaleMultiSessionPreference();
        return false;
      }
      const slot = getOrCreateTabSessionSlot();
      if (!slot) {
        clearStaleMultiSessionPreference();
        return false;
      }
      createdNewV2Slot = true;
    } else if (
      existingBefore.isLegacy &&
      !wasEnabled &&
      !isMultiSessionSupported()
    ) {
      return false;
    }
  }

  try {
    window.localStorage.setItem(
      MULTI_SESSION_STORAGE_KEY,
      enabled ? "true" : "false"
    );
    const verifiedState = readStoredPreference();
    if (enabled) {
      if (verifiedState !== "enabled") {
        throw new Error(
          "Stored multi-session preference could not be read back."
        );
      }
      stalePreferenceBlocked = false;
      clearDurableDisabledOverride();
      if (!getOrCreateTabSessionSlot()) {
        throw new Error("Active tab session slot could not be verified.");
      }
    } else if (verifiedState === "disabled") {
      stalePreferenceBlocked = false;
      clearDurableDisabledOverride();
    } else {
      clearStaleMultiSessionPreference();
    }
  } catch {
    if (createdNewV2Slot) {
      try {
        window.sessionStorage.removeItem(TAB_SLOT_STORAGE_KEY);
      } catch {
        // Ignore storage errors in restricted environments
      }
    }
    clearStaleMultiSessionPreference();
    if (wasEnabled) {
      window.dispatchEvent(
        new CustomEvent(MULTI_SESSION_CHANGE_EVENT, {
          detail: { enabled: false },
        })
      );
    }
    return false;
  }

  window.dispatchEvent(
    new CustomEvent(MULTI_SESSION_CHANGE_EVENT, { detail: { enabled } })
  );
  return enabled;
}

function generateSlotId(): string | null {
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
  return null;
}

export function getOrCreateTabSessionSlot(): string {
  if (typeof window === "undefined") {
    return "";
  }
  const existing = readExistingTabSessionSlot();
  if (!existing.storageAvailable) {
    return "";
  }
  if (existing.slot) {
    return existing.slot;
  }
  if (!isMultiSessionSupported()) {
    return "";
  }
  const created = generateSlotId();
  if (!created) {
    return "";
  }
  try {
    window.sessionStorage.setItem(TAB_SLOT_STORAGE_KEY, created);
    return created;
  } catch {
    return "";
  }
}

export function getActiveSessionSlotHeader(): Record<string, string> {
  if (typeof window === "undefined") {
    return {};
  }
  if (!hasValidPersistedPreference()) {
    return {};
  }
  const slot = getOrCreateTabSessionSlot();
  if (!slot) {
    return {};
  }
  return { [SESSION_SLOT_HEADER_NAME]: slot };
}
