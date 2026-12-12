"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { ChevronDown } from "lucide-react";

export interface DropdownItem {
  id: string;
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

export interface DropdownProps {
  triggerLabel: ReactNode;
  triggerAriaLabel?: string;
  triggerClassName?: string;
  header?: ReactNode;
  items: readonly DropdownItem[];
  align?: "left" | "right";
  disabled?: boolean;
}

function getEnabledMenuItems(menu: HTMLElement | null): HTMLButtonElement[] {
  if (!menu) {
    return [];
  }
  return Array.from(
    menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')
  ).filter(
    (item) =>
      item.isConnected &&
      !item.disabled &&
      !item.hasAttribute("disabled") &&
      item.getAttribute("aria-disabled") !== "true" &&
      !item.hidden &&
      item.getAttribute("aria-hidden") !== "true"
  );
}

export function Dropdown({
  triggerLabel,
  triggerAriaLabel,
  triggerClassName = "",
  header,
  items,
  align = "right",
  disabled = false,
}: DropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const pendingFocusRef = useRef<"first" | "last" | null>(null);
  const menuId = useId();

  const restoreTriggerFocus = useCallback(() => {
    if (triggerRef.current && triggerRef.current.isConnected) {
      triggerRef.current.focus();
    }
  }, []);

  const closeMenu = useCallback(
    (shouldRestoreFocus: boolean) => {
      pendingFocusRef.current = null;
      setIsOpen(false);
      if (shouldRestoreFocus) {
        restoreTriggerFocus();
      }
    },
    [restoreTriggerFocus]
  );

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const pending = pendingFocusRef.current;
    if (pending) {
      pendingFocusRef.current = null;
      const enabledItems = getEnabledMenuItems(menuRef.current);
      const target =
        pending === "last"
          ? enabledItems[enabledItems.length - 1]
          : enabledItems[0];
      if (target) {
        target.focus();
      } else if (menuRef.current) {
        menuRef.current.focus();
      }
    }

    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        closeMenu(false);
      }
    };

    const handleDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleDocumentKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleDocumentKeyDown);
    };
  }, [isOpen, closeMenu]);

  const handleTriggerKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>
  ) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!isOpen) {
        pendingFocusRef.current = "first";
        setIsOpen(true);
      } else {
        const enabledItems = getEnabledMenuItems(menuRef.current);
        enabledItems[0]?.focus();
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) {
        pendingFocusRef.current = "last";
        setIsOpen(true);
      } else {
        const enabledItems = getEnabledMenuItems(menuRef.current);
        enabledItems[enabledItems.length - 1]?.focus();
      }
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!isOpen) {
        pendingFocusRef.current = "first";
        setIsOpen(true);
      } else {
        closeMenu(true);
      }
      return;
    }

    if (event.key === "Tab" && isOpen) {
      closeMenu(false);
    }
  };

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu(true);
      return;
    }

    if (event.key === "Tab") {
      // Restore focus to trigger before closing so native Tab/Shift+Tab
      // moves cleanly relative to the trigger instead of falling to <body>.
      if (triggerRef.current && triggerRef.current.isConnected) {
        triggerRef.current.focus();
      }
      closeMenu(false);
      return;
    }

    const enabledItems = getEnabledMenuItems(menuRef.current);
    if (enabledItems.length === 0) {
      return;
    }

    const currentIndex = enabledItems.findIndex(
      (item) => item === document.activeElement
    );

    if (event.key === "ArrowDown") {
      event.preventDefault();
      const nextIndex =
        currentIndex === -1 ? 0 : (currentIndex + 1) % enabledItems.length;
      enabledItems[nextIndex]?.focus();
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      const prevIndex =
        currentIndex <= 0 ? enabledItems.length - 1 : currentIndex - 1;
      enabledItems[prevIndex]?.focus();
      return;
    }

    if (event.key === "Home") {
      event.preventDefault();
      enabledItems[0]?.focus();
      return;
    }

    if (event.key === "End") {
      event.preventDefault();
      enabledItems[enabledItems.length - 1]?.focus();
    }
  };

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={menuId}
        aria-label={triggerAriaLabel}
        onClick={() => {
          if (disabled) {
            return;
          }
          pendingFocusRef.current = null;
          setIsOpen((prev) => !prev);
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3] disabled:cursor-not-allowed disabled:opacity-55 ${triggerClassName}`}
      >
        <span>{triggerLabel}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {isOpen ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          tabIndex={-1}
          onKeyDown={handleMenuKeyDown}
          className={`absolute z-40 mt-1.5 min-w-56 rounded-[10px] border border-[#d5dbdb] bg-white py-1 shadow-[0_4px_20px_1px_rgba(0,7,22,0.16)] focus:outline-none ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {header ? (
            <div className="border-b border-[#eaeded] px-3.5 py-2.5">
              {header}
            </div>
          ) : null}
          <div className="py-1">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={item.disabled}
                aria-disabled={item.disabled || undefined}
                onClick={() => {
                  closeMenu(false);
                  item.onSelect();
                }}
                className={`flex w-full items-center gap-2 px-3.5 py-2 text-left text-sm transition-colors focus:bg-[#f2f8fd] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
                  item.danger
                    ? "text-[#d13212] hover:bg-[#fdf3f1] focus:bg-[#fdf3f1]"
                    : "text-[#16191f] hover:bg-[#f2f8fd]"
                }`}
              >
                {item.icon ? (
                  <span aria-hidden="true">{item.icon}</span>
                ) : null}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
