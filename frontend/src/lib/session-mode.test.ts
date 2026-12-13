import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearLegacyTabSessionSlot,
  getActiveSessionSlotHeader,
  getMultiSessionUnavailableReason,
  getOrCreateTabSessionSlot,
  isMultiSessionEnabled,
  isMultiSessionSupported,
  LEGACY_TAB_SLOT_STORAGE_KEY,
  MULTI_SESSION_CHANGE_EVENT,
  MULTI_SESSION_DISABLED_OVERRIDE_KEY,
  MULTI_SESSION_STORAGE_KEY,
  SESSION_SLOT_HEADER_NAME,
  setMultiSessionEnabled,
  TAB_SLOT_STORAGE_KEY,
} from "./session-mode";

describe("session-mode Web Crypto slot generation and legacy continuity", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.localStorage.clear();
    window.sessionStorage.clear();
    // Ensure any in-memory blocked state from read-only storage tests is reset
    isMultiSessionEnabled();
  });

  it("enables multi-session, dispatches event, and generates a secure v2 tab slot when Web Crypto is available", () => {
    const onChange = vi.fn();
    window.addEventListener(MULTI_SESSION_CHANGE_EVENT, onChange);

    try {
      expect(isMultiSessionSupported()).toBe(true);
      const enabled = setMultiSessionEnabled(true);
      const slot = getOrCreateTabSessionSlot();

      expect(enabled).toBe(true);
      expect(isMultiSessionEnabled()).toBe(true);
      expect(getMultiSessionUnavailableReason()).toBeNull();
      expect(window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY)).toBe(
        "true"
      );
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(slot).toMatch(/^t_[0-9a-f]{12}$/);
      expect(window.sessionStorage.getItem(TAB_SLOT_STORAGE_KEY)).toBe(slot);
      expect(getActiveSessionSlotHeader()).toEqual({
        [SESSION_SLOT_HEADER_NAME]: slot,
      });
    } finally {
      window.removeEventListener(MULTI_SESSION_CHANGE_EVENT, onChange);
    }
  });

  it("does not persist enabled state or dispatch event when Web Crypto is unavailable", () => {
    vi.stubGlobal("crypto", undefined);
    const onChange = vi.fn();
    window.addEventListener(MULTI_SESSION_CHANGE_EVENT, onChange);

    try {
      expect(isMultiSessionSupported()).toBe(false);
      const enabled = setMultiSessionEnabled(true);

      expect(enabled).toBe(false);
      expect(isMultiSessionEnabled()).toBe(false);
      expect(getMultiSessionUnavailableReason()).toBe("crypto");
      expect(window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY)).toBeNull();
      expect(onChange).not.toHaveBeenCalled();
      expect(getOrCreateTabSessionSlot()).toBe("");
      expect(window.sessionStorage.getItem(TAB_SLOT_STORAGE_KEY)).toBeNull();
      expect(getActiveSessionSlotHeader()).toEqual({});
    } finally {
      window.removeEventListener(MULTI_SESSION_CHANGE_EVENT, onChange);
    }
  });

  it("remains disabled and dispatches no event when crypto.getRandomValues is unavailable", () => {
    vi.stubGlobal("crypto", {});
    const onChange = vi.fn();
    window.addEventListener(MULTI_SESSION_CHANGE_EVENT, onChange);

    try {
      expect(isMultiSessionSupported()).toBe(false);
      const enabled = setMultiSessionEnabled(true);

      expect(enabled).toBe(false);
      expect(isMultiSessionEnabled()).toBe(false);
      expect(getMultiSessionUnavailableReason()).toBe("crypto");
      expect(window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY)).toBeNull();
      expect(onChange).not.toHaveBeenCalled();
      expect(getOrCreateTabSessionSlot()).toBe("");
      expect(window.sessionStorage.getItem(TAB_SLOT_STORAGE_KEY)).toBeNull();
      expect(getActiveSessionSlotHeader()).toEqual({});
    } finally {
      window.removeEventListener(MULTI_SESSION_CHANGE_EVENT, onChange);
    }
  });

  it("preserves an existing legacy slot and sends its original header until logout or expiry", () => {
    const legacySlot = "t_legacy1234";
    window.localStorage.setItem(MULTI_SESSION_STORAGE_KEY, "true");
    window.sessionStorage.setItem(LEGACY_TAB_SLOT_STORAGE_KEY, legacySlot);

    expect(isMultiSessionEnabled()).toBe(true);
    expect(getMultiSessionUnavailableReason()).toBeNull();
    expect(getOrCreateTabSessionSlot()).toBe(legacySlot);
    expect(
      window.sessionStorage.getItem(LEGACY_TAB_SLOT_STORAGE_KEY)
    ).toBe(legacySlot);
    expect(window.sessionStorage.getItem(TAB_SLOT_STORAGE_KEY)).toBeNull();
    expect(getActiveSessionSlotHeader()).toEqual({
      [SESSION_SLOT_HEADER_NAME]: legacySlot,
    });

    // After logout or confirmed 401 expiry clears the legacy slot, new sessions use v2
    clearLegacyTabSessionSlot();
    expect(
      window.sessionStorage.getItem(LEGACY_TAB_SLOT_STORAGE_KEY)
    ).toBeNull();

    const newV2Slot = getOrCreateTabSessionSlot();
    expect(newV2Slot).toMatch(/^t_[0-9a-f]{12}$/);
    expect(newV2Slot).not.toBe(legacySlot);
    expect(window.sessionStorage.getItem(TAB_SLOT_STORAGE_KEY)).toBe(newV2Slot);
    expect(getActiveSessionSlotHeader()).toEqual({
      [SESSION_SLOT_HEADER_NAME]: newV2Slot,
    });
  });

  it("preserves an active legacy slot even when Web Crypto is unavailable so existing sessions are not orphaned", () => {
    const legacySlot = "t_0123456789ab";
    window.localStorage.setItem(MULTI_SESSION_STORAGE_KEY, "true");
    window.sessionStorage.setItem(LEGACY_TAB_SLOT_STORAGE_KEY, legacySlot);
    vi.stubGlobal("crypto", undefined);

    expect(isMultiSessionSupported()).toBe(false);
    expect(isMultiSessionEnabled()).toBe(true);
    expect(getMultiSessionUnavailableReason()).toBeNull();
    expect(getOrCreateTabSessionSlot()).toBe(legacySlot);
    expect(getActiveSessionSlotHeader()).toEqual({
      [SESSION_SLOT_HEADER_NAME]: legacySlot,
    });
    expect(window.sessionStorage.getItem(TAB_SLOT_STORAGE_KEY)).toBeNull();

    // Once the legacy slot is cleared on logout/expiry, Web Crypto unavailability disables multi-session
    clearLegacyTabSessionSlot();
    expect(isMultiSessionEnabled()).toBe(false);
    expect(getMultiSessionUnavailableReason()).toBe("crypto");
    expect(getOrCreateTabSessionSlot()).toBe("");
    expect(getActiveSessionSlotHeader()).toEqual({});
  });

  it("reports disabled and emits no header when preference is true but sessionStorage is unavailable", () => {
    window.localStorage.setItem(MULTI_SESSION_STORAGE_KEY, "true");
    const originalGetItem = Storage.prototype.getItem;
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (
      this: Storage,
      key: string
    ) {
      if (this === window.sessionStorage) {
        throw new DOMException("Storage unavailable", "SecurityError");
      }
      return originalGetItem.call(this, key);
    });

    expect(isMultiSessionEnabled()).toBe(false);
    expect(getMultiSessionUnavailableReason()).toBe("storage");
    expect(getOrCreateTabSessionSlot()).toBe("");
    expect(getActiveSessionSlotHeader()).toEqual({});
  });

  it("reports disabled and emits no header when preference is true but sessionStorage.setItem fails", () => {
    window.localStorage.setItem(MULTI_SESSION_STORAGE_KEY, "true");
    const originalSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string
    ) {
      if (this === window.sessionStorage) {
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      }
      return originalSetItem.call(this, key, value);
    });

    expect(isMultiSessionEnabled()).toBe(false);
    expect(getMultiSessionUnavailableReason()).toBe("storage");
    expect(getOrCreateTabSessionSlot()).toBe("");
    expect(getActiveSessionSlotHeader()).toEqual({});
  });

  it("prevents stale true preference from reactivating multi-session after localStorage.setItem fails", () => {
    window.localStorage.setItem(MULTI_SESSION_STORAGE_KEY, "true");
    const originalSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string
    ) {
      if (this === window.localStorage) {
        throw new DOMException("Storage quota exceeded", "QuotaExceededError");
      }
      return originalSetItem.call(this, key, value);
    });

    const enabled = setMultiSessionEnabled(true);

    expect(enabled).toBe(false);
    expect(isMultiSessionEnabled()).toBe(false);
    expect(getActiveSessionSlotHeader()).toEqual({});
    expect(window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY)).toBeNull();
  });

  it("prevents stale true preference from reactivating multi-session even when both localStorage.setItem and removeItem fail", () => {
    window.localStorage.setItem(MULTI_SESSION_STORAGE_KEY, "true");
    const v2Slot = "t_abcdef012345";
    window.sessionStorage.setItem(TAB_SLOT_STORAGE_KEY, v2Slot);

    const originalSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string
    ) {
      if (this === window.localStorage) {
        throw new DOMException("Storage read-only", "SecurityError");
      }
      return originalSetItem.call(this, key, value);
    });
    const originalRemoveItem = Storage.prototype.removeItem;
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function (
      this: Storage,
      key: string
    ) {
      if (this === window.localStorage) {
        throw new DOMException("Storage read-only", "SecurityError");
      }
      return originalRemoveItem.call(this, key);
    });

    const enabled = setMultiSessionEnabled(false);

    expect(enabled).toBe(false);
    // Even though localStorage still holds stale "true", effective state stays disabled
    expect(window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY)).toBe("true");
    expect(isMultiSessionEnabled()).toBe(false);
    expect(getMultiSessionUnavailableReason()).toBe("storage");
    expect(getActiveSessionSlotHeader()).toEqual({});
  });

  it("returns false and dispatches no event when localStorage.setItem throws from disabled state", () => {
    const originalSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string
    ) {
      if (this === window.localStorage) {
        throw new DOMException("Storage quota exceeded", "QuotaExceededError");
      }
      return originalSetItem.call(this, key, value);
    });

    const onChange = vi.fn();
    window.addEventListener(MULTI_SESSION_CHANGE_EVENT, onChange);

    try {
      const enabled = setMultiSessionEnabled(true);

      expect(enabled).toBe(false);
      expect(isMultiSessionEnabled()).toBe(false);
      expect(window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY)).toBeNull();
      expect(window.sessionStorage.getItem(TAB_SLOT_STORAGE_KEY)).toBeNull();
      expect(getActiveSessionSlotHeader()).toEqual({});
      expect(onChange).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener(MULTI_SESSION_CHANGE_EVENT, onChange);
    }
  });

  it("keeps multi-session durably disabled across module reload when disabling fails on both localStorage setItem and removeItem", async () => {
    // 1. Enable multi-session successfully
    expect(setMultiSessionEnabled(true)).toBe(true);
    const v2Slot = getOrCreateTabSessionSlot();
    expect(v2Slot).toMatch(/^t_[0-9a-f]{12}$/);
    expect(window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY)).toBe("true");
    expect(window.sessionStorage.getItem(TAB_SLOT_STORAGE_KEY)).toBe(v2Slot);

    // 2. Make localStorage setItem and removeItem fail
    const originalSetItem = Storage.prototype.setItem;
    const setItemSpy = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(function (this: Storage, key: string, value: string) {
        if (this === window.localStorage) {
          throw new DOMException("Storage read-only", "SecurityError");
        }
        return originalSetItem.call(this, key, value);
      });
    const originalRemoveItem = Storage.prototype.removeItem;
    const removeItemSpy = vi
      .spyOn(Storage.prototype, "removeItem")
      .mockImplementation(function (this: Storage, key: string) {
        if (this === window.localStorage) {
          throw new DOMException("Storage read-only", "SecurityError");
        }
        return originalRemoveItem.call(this, key);
      });

    // 3. Attempt to disable multi-session
    expect(setMultiSessionEnabled(false)).toBe(false);
    expect(window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY)).toBe("true");
    expect(
      window.sessionStorage.getItem(MULTI_SESSION_DISABLED_OVERRIDE_KEY)
    ).toBe("true");
    expect(isMultiSessionEnabled()).toBe(false);
    expect(getActiveSessionSlotHeader()).toEqual({});

    // 4. Simulate module reinitialization / page reload (fresh module memory)
    vi.resetModules();
    const reloaded = await import("./session-mode");

    // 5. Verify multi-session does not reactivate and no stale X-Session-Slot header is sent
    expect(window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY)).toBe("true");
    expect(window.sessionStorage.getItem(TAB_SLOT_STORAGE_KEY)).toBe(v2Slot);
    expect(reloaded.isMultiSessionEnabled()).toBe(false);
    expect(reloaded.getMultiSessionUnavailableReason()).toBe("storage");
    expect(reloaded.getActiveSessionSlotHeader()).toEqual({});

    // 6. Once localStorage recovers, disabling or re-enabling clears the durable override
    setItemSpy.mockRestore();
    removeItemSpy.mockRestore();
    expect(reloaded.setMultiSessionEnabled(false)).toBe(false);
    expect(window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY)).toBe(
      "false"
    );
    expect(
      window.sessionStorage.getItem(MULTI_SESSION_DISABLED_OVERRIDE_KEY)
    ).toBeNull();
    expect(reloaded.getMultiSessionUnavailableReason()).toBeNull();
  });

  it("preserves durable disable override when localStorage getItem, setItem, and removeItem all fail, even across reload and subsequent localStorage recovery", async () => {
    // 1. Enable multi-session with a v2 slot
    expect(setMultiSessionEnabled(true)).toBe(true);
    const v2Slot = getOrCreateTabSessionSlot();
    expect(v2Slot).toMatch(/^t_[0-9a-f]{12}$/);
    expect(window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY)).toBe("true");
    expect(window.sessionStorage.getItem(TAB_SLOT_STORAGE_KEY)).toBe(v2Slot);

    // 2. Make localStorage reads, writes, and removal all fail while sessionStorage remains available
    const originalGetItem = Storage.prototype.getItem;
    const getItemSpy = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(function (this: Storage, key: string) {
        if (this === window.localStorage) {
          throw new DOMException("Storage unavailable", "SecurityError");
        }
        return originalGetItem.call(this, key);
      });
    const originalSetItem = Storage.prototype.setItem;
    const setItemSpy = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(function (this: Storage, key: string, value: string) {
        if (this === window.localStorage) {
          throw new DOMException("Storage unavailable", "SecurityError");
        }
        return originalSetItem.call(this, key, value);
      });
    const originalRemoveItem = Storage.prototype.removeItem;
    const removeItemSpy = vi
      .spyOn(Storage.prototype, "removeItem")
      .mockImplementation(function (this: Storage, key: string) {
        if (this === window.localStorage) {
          throw new DOMException("Storage unavailable", "SecurityError");
        }
        return originalRemoveItem.call(this, key);
      });

    // 3. Attempt to disable multi-session while localStorage is completely inaccessible
    expect(setMultiSessionEnabled(false)).toBe(false);
    expect(
      window.sessionStorage.getItem(MULTI_SESSION_DISABLED_OVERRIDE_KEY)
    ).toBe("true");
    expect(isMultiSessionEnabled()).toBe(false);
    expect(getActiveSessionSlotHeader()).toEqual({});

    // 4. Reload / reinitialize module while localStorage is still failing
    vi.resetModules();
    const reloaded = await import("./session-mode");

    // Reads while localStorage is still unreadable must NOT clear the durable override
    expect(reloaded.isMultiSessionEnabled()).toBe(false);
    expect(reloaded.getActiveSessionSlotHeader()).toEqual({});
    expect(reloaded.getMultiSessionUnavailableReason()).toBe("storage");
    expect(
      window.sessionStorage.getItem(MULTI_SESSION_DISABLED_OVERRIDE_KEY)
    ).toBe("true");

    // 5. Restore localStorage access (old "true" preference and v2 slot are still present)
    getItemSpy.mockRestore();
    setItemSpy.mockRestore();
    removeItemSpy.mockRestore();

    expect(window.localStorage.getItem(MULTI_SESSION_STORAGE_KEY)).toBe("true");
    expect(window.sessionStorage.getItem(TAB_SLOT_STORAGE_KEY)).toBe(v2Slot);

    // 6. Verify old "true" preference and v2 slot do NOT reactivate and no X-Session-Slot header is sent
    expect(reloaded.isMultiSessionEnabled()).toBe(false);
    expect(reloaded.getMultiSessionUnavailableReason()).toBe("storage");
    expect(reloaded.getActiveSessionSlotHeader()).toEqual({});
  });

  it("fails safely and dispatches no event when localStorage.getItem throws while setItem succeeds and sessionStorage is available", () => {
    const originalGetItem = Storage.prototype.getItem;
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (
      this: Storage,
      key: string
    ) {
      if (this === window.localStorage) {
        throw new DOMException("Storage read blocked", "SecurityError");
      }
      return originalGetItem.call(this, key);
    });

    const onChange = vi.fn();
    window.addEventListener(MULTI_SESSION_CHANGE_EVENT, onChange);

    try {
      expect(getMultiSessionUnavailableReason()).toBe("storage");
      const enabled = setMultiSessionEnabled(true);

      expect(enabled).toBe(false);
      expect(onChange).not.toHaveBeenCalled();
      expect(isMultiSessionEnabled()).toBe(false);
      expect(getMultiSessionUnavailableReason()).toBe("storage");
      expect(window.sessionStorage.getItem(TAB_SLOT_STORAGE_KEY)).toBeNull();
      expect(getActiveSessionSlotHeader()).toEqual({});
    } finally {
      window.removeEventListener(MULTI_SESSION_CHANGE_EVENT, onChange);
    }
  });
});
