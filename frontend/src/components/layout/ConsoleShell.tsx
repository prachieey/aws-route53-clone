"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Info, Keyboard, X } from "lucide-react";
import { RequireAuth } from "@/features/auth";
import {
  KeyboardShortcutsModal,
  useGlobalShortcuts,
} from "@/features/shortcuts";
import { ConsoleHeader } from "./ConsoleHeader";
import { ConsoleSidebar } from "./ConsoleSidebar";

export const OPEN_HELP_PANEL_EVENT = "route53:open-help-panel";

export interface ConsoleShellProps {
  children: ReactNode;
}

export function ConsoleShell({ children }: ConsoleShellProps) {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);

  const toggleShortcutsModal = useCallback(() => {
    setIsShortcutsOpen((prev) => !prev);
  }, []);

  useEffect(() => {
    const onOpenHelp = () => setIsHelpOpen(true);
    window.addEventListener(OPEN_HELP_PANEL_EVENT, onOpenHelp);
    return () => window.removeEventListener(OPEN_HELP_PANEL_EVENT, onOpenHelp);
  }, []);

  useGlobalShortcuts({
    isShortcutsModalOpen: isShortcutsOpen,
    onToggleShortcutsModal: toggleShortcutsModal,
  });

  return (
    <RequireAuth>
      <div className="flex min-h-screen flex-col bg-white">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-[8px] focus:bg-white focus:px-3 focus:py-1.5 focus:text-sm focus:font-bold focus:text-[#0972d3] focus:shadow"
        >
          Skip to main content
        </a>

        <ConsoleHeader
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          onToggleHelpPanel={() => setIsHelpOpen((prev) => !prev)}
          onOpenShortcuts={() => setIsShortcutsOpen(true)}
        />

        <div className="flex flex-1">
          <ConsoleSidebar
            isCollapsed={isSidebarCollapsed}
            onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
            isMobileOpen={isMobileMenuOpen}
            onCloseMobile={() => setIsMobileMenuOpen(false)}
          />

          <div className="flex min-w-0 flex-1 flex-col bg-[#f2f3f3]">
            <main
              id="main-content"
              className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8"
            >
              <div className="mx-auto w-full max-w-[1440px]">{children}</div>
            </main>

            {/* AWS Console Bottom Utility Bar */}
            <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-[#d5dbdb] bg-white px-4 py-1.5 text-[11px] text-[#545b64] sm:px-6 lg:px-8">
              <div className="flex items-center gap-3">
                <span>Amazon Route 53</span>
                <span className="text-[#d5dbdb]">|</span>
                <span>SQLite Control Plane</span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsShortcutsOpen(true)}
                  className="inline-flex items-center gap-1 text-[#0972d3] hover:text-[#033160] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
                >
                  <Keyboard className="h-3 w-3" aria-hidden="true" />
                  <span>Shortcuts (?)</span>
                </button>
                <span className="text-[#d5dbdb]">|</span>
                <span>Global</span>
              </div>
            </footer>
          </div>

          {/* Cloudscape Right Tools / Info Drawer */}
          {isHelpOpen ? (
            <div
              className="fixed inset-0 z-30 bg-[#000716]/30 xl:hidden"
              aria-hidden="true"
              onClick={() => setIsHelpOpen(false)}
            />
          ) : null}
          <aside
            aria-label="Help panel"
            className={`shrink-0 flex-col border-l border-[#d5dbdb] bg-white transition-[width] duration-150 ${
              isHelpOpen
                ? "fixed inset-y-0 right-0 top-11 z-40 flex w-72 shadow-xl xl:static xl:z-auto xl:flex xl:shadow-none"
                : "hidden w-11 xl:flex"
            }`}
          >
            {isHelpOpen ? (
              <div className="flex h-full flex-col">
                <div className="flex items-center justify-between border-b border-[#e9ebed] px-5 py-3.5">
                  <span className="text-[16px] font-bold text-[#000716]">
                    Route 53 Info
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsHelpOpen(false)}
                    aria-label="Close help panel"
                    className="rounded-[6px] p-1 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#000716]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-[13px] leading-5 text-[#414d5c]">
                  <div>
                    <h3 className="font-bold text-[#000716]">Hosted zones</h3>
                    <p className="mt-1">
                      A hosted zone is a container for records that define how
                      you want to route traffic for a domain and its subdomains.
                    </p>
                  </div>
                  <div className="border-t border-[#e9ebed] pt-3">
                    <h3 className="font-bold text-[#000716]">
                      Supported DNS record types
                    </h3>
                    <p className="mt-1">
                      Manage all 9 standard record types: A, AAAA, CNAME, TXT,
                      MX, NS, PTR, SRV, and CAA with full RFC-aligned
                      validation.
                    </p>
                  </div>
                  <div className="border-t border-[#e9ebed] pt-3">
                    <h3 className="font-bold text-[#000716]">CNAME rules</h3>
                    <p className="mt-1">
                      CNAME records cannot be created at the zone apex and
                      cannot coexist with other record types at the same name.
                    </p>
                  </div>
                  <div className="border-t border-[#e9ebed] pt-3">
                    <h3 className="font-bold text-[#000716]">
                      Keyboard shortcuts
                    </h3>
                    <p className="mt-1">
                      Press{" "}
                      <kbd className="rounded border border-[#d5dbdb] bg-[#fafafa] px-1 py-0.5 font-mono text-[11px] font-bold text-[#16191f]">
                        ?
                      </kbd>{" "}
                      at any time to view navigation and action shortcuts.
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsShortcutsOpen(true)}
                      className="mt-2 text-[12px] font-bold text-[#0972d3] hover:text-[#033160] hover:underline"
                    >
                      Open shortcuts guide
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center py-3">
                <button
                  type="button"
                  onClick={() => setIsHelpOpen(true)}
                  aria-label="Open help panel"
                  title="Info"
                  className="rounded-[6px] p-1.5 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#000716]"
                >
                  <Info className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </aside>
        </div>

        <KeyboardShortcutsModal
          isOpen={isShortcutsOpen}
          onClose={() => setIsShortcutsOpen(false)}
        />
      </div>
    </RequireAuth>
  );
}
