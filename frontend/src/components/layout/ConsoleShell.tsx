"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import {
  Info,
  Keyboard,
  Link2,
  Menu,
  Smartphone,
  Terminal,
  Wrench,
  X,
} from "lucide-react";
import { RequireAuth } from "@/features/auth";
import {
  KeyboardShortcutsModal,
  useGlobalShortcuts,
} from "@/features/shortcuts";
import { Breadcrumb, type BreadcrumbItem } from "@/components/ui";
import { CloudShellDrawer } from "./CloudShellDrawer";
import { ConsoleHeader } from "./ConsoleHeader";
import { ConsoleSidebar } from "./ConsoleSidebar";

export const OPEN_HELP_PANEL_EVENT = "route53:open-help-panel";
export const SET_BREADCRUMB_LABEL_EVENT = "route53:set-breadcrumb-label";

export interface ConsoleShellProps {
  children: ReactNode;
}

function getBreadcrumbsForPath(
  pathname: string,
  customDetailLabel: string | null
): BreadcrumbItem[] {
  if (pathname === "/" || pathname === "") {
    return [
      { label: "Route 53", href: "/hosted-zones" },
      { label: "Dashboard" },
    ];
  }
  if (pathname === "/hosted-zones") {
    return [
      { label: "Route 53", href: "/hosted-zones" },
      { label: "Hosted zones" },
    ];
  }
  if (pathname.startsWith("/hosted-zones/")) {
    const zoneId = decodeURIComponent(
      pathname.slice("/hosted-zones/".length).split("/")[0] || ""
    );
    return [
      { label: "Route 53", href: "/hosted-zones" },
      { label: "Hosted zones", href: "/hosted-zones" },
      { label: customDetailLabel || zoneId },
    ];
  }
  if (pathname.startsWith("/health-checks")) {
    return [
      { label: "Route 53", href: "/hosted-zones" },
      { label: "Health checks" },
    ];
  }
  if (pathname.startsWith("/traffic-policies")) {
    return [
      { label: "Route 53", href: "/hosted-zones" },
      { label: "Traffic policies" },
    ];
  }
  if (pathname.startsWith("/resolver")) {
    return [
      { label: "Route 53", href: "/hosted-zones" },
      { label: "Resolver" },
    ];
  }
  if (pathname.startsWith("/profiles")) {
    return [
      { label: "Route 53", href: "/hosted-zones" },
      { label: "Profiles" },
    ];
  }
  return [{ label: "Route 53", href: "/hosted-zones" }];
}

export function ConsoleShell({ children }: ConsoleShellProps) {
  const pathname = usePathname();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isCloudShellOpen, setIsCloudShellOpen] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState("us-east-1");
  const [customDetailLabel, setCustomDetailLabel] = useState<string | null>(null);

  const toggleShortcutsModal = useCallback(() => {
    setIsShortcutsOpen((prev) => !prev);
  }, []);

  useEffect(() => {
    setCustomDetailLabel(null);
  }, [pathname]);

  useEffect(() => {
    const onOpenHelp = () => setIsHelpOpen(true);
    const onSetLabel = (event: Event) => {
      const detail = (event as CustomEvent<string | null>).detail;
      setCustomDetailLabel(typeof detail === "string" ? detail : null);
    };
    window.addEventListener(OPEN_HELP_PANEL_EVENT, onOpenHelp);
    window.addEventListener(SET_BREADCRUMB_LABEL_EVENT, onSetLabel);
    return () => {
      window.removeEventListener(OPEN_HELP_PANEL_EVENT, onOpenHelp);
      window.removeEventListener(SET_BREADCRUMB_LABEL_EVENT, onSetLabel);
    };
  }, []);

  useGlobalShortcuts({
    isShortcutsModalOpen: isShortcutsOpen,
    onToggleShortcutsModal: toggleShortcutsModal,
  });

  const breadcrumbs = getBreadcrumbsForPath(pathname, customDetailLabel);

  return (
    <RequireAuth>
      <div className="flex min-h-screen flex-col bg-white">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-[4px] focus:bg-white focus:px-3 focus:py-1.5 focus:text-sm focus:font-bold focus:text-[#0972d3] focus:shadow"
        >
          Skip to main content
        </a>

        <ConsoleHeader
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          onToggleHelpPanel={() => setIsHelpOpen((prev) => !prev)}
          onOpenShortcuts={() => setIsShortcutsOpen(true)}
          onToggleCloudShell={() => setIsCloudShellOpen((prev) => !prev)}
          isCloudShellOpen={isCloudShellOpen}
          selectedRegion={selectedRegion}
          onSelectRegion={setSelectedRegion}
        />

        {/* AWS Route 53 Service Sub-Header / Breadcrumb Bar */}
        <div className="flex h-[36px] shrink-0 items-center justify-between border-b border-[#eaeded] bg-white px-2.5 sm:px-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined" && window.innerWidth < 768) {
                  setIsMobileMenuOpen(true);
                } else {
                  setIsSidebarCollapsed((prev) => !prev);
                }
              }}
              aria-label="Toggle Route 53 navigation"
              className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[4px] bg-[#0073bb] text-white transition-colors hover:bg-[#005a94] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
            >
              <Menu className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <Breadcrumb items={breadcrumbs} />
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setIsHelpOpen((prev) => !prev)}
              aria-label="Open help panel"
              title="Info"
              className="rounded-[4px] p-1 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
            >
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setIsShortcutsOpen(true)}
              aria-label="Open keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="rounded-[4px] p-1 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex flex-1">
          <ConsoleSidebar
            isCollapsed={isSidebarCollapsed}
            onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
            isMobileOpen={isMobileMenuOpen}
            onCloseMobile={() => setIsMobileMenuOpen(false)}
          />

          <div className="flex min-w-0 flex-1 flex-col bg-white">
            <main
              id="main-content"
              className="min-w-0 flex-1 px-4 py-4 sm:px-6"
            >
              <div className="w-full">{children}</div>
            </main>
          </div>

          {/* Right Help / Info Drawer (only shown when toggled open) */}
          {isHelpOpen ? (
            <>
              <div
                className="fixed inset-0 z-30 bg-[#000716]/30 xl:hidden"
                aria-hidden="true"
                onClick={() => setIsHelpOpen(false)}
              />
              <aside
                aria-label="Help panel"
                className="fixed inset-y-0 right-0 top-[80px] z-40 flex w-72 shrink-0 flex-col border-l border-[#d5dbdb] bg-white shadow-xl xl:static xl:z-auto xl:shadow-none"
              >
                <div className="flex items-center justify-between border-b border-[#eaeded] px-4 py-3">
                  <span className="text-[14px] font-bold text-[#16191f]">
                    Route 53 Info
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsHelpOpen(false)}
                    aria-label="Close help panel"
                    className="rounded-[4px] p-1 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3 text-[12.5px] leading-5 text-[#414d5c]">
                  <div>
                    <h4 className="font-bold text-[#16191f]">Hosted zones</h4>
                    <p className="mt-1">
                      A hosted zone is a container for records that define how
                      you want to route traffic for a domain and its subdomains.
                    </p>
                  </div>
                  <div>
                    <h4 className="font-bold text-[#16191f]">
                      Supported DNS record types
                    </h4>
                    <p className="mt-1">
                      Manage all 9 standard record types: A, AAAA, CNAME, TXT,
                      MX, NS, PTR, SRV, and CAA with RFC-aligned validation.
                    </p>
                  </div>
                  <div>
                    <h4 className="font-bold text-[#16191f]">CNAME rules</h4>
                    <p className="mt-1">
                      CNAME records cannot be created at the zone apex and
                      cannot coexist with other record types at the same name.
                    </p>
                  </div>
                  <div className="border-t border-[#eaeded] pt-3">
                    <h4 className="font-bold text-[#16191f]">
                      Keyboard shortcuts
                    </h4>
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
                      className="mt-1.5 text-[12px] font-semibold text-[#0972d3] hover:text-[#033160] hover:underline"
                    >
                      Open shortcuts guide
                    </button>
                  </div>
                </div>
              </aside>
            </>
          ) : null}
        </div>

        {/* Interactive AWS CloudShell Bottom Drawer */}
        <CloudShellDrawer
          isOpen={isCloudShellOpen}
          onClose={() => setIsCloudShellOpen(false)}
          region={selectedRegion}
        />

        {/* AWS Console Bottom Utility Footer Bar */}
        <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-[#eaeded] bg-white px-3 py-1.5 text-[11px] text-[#545b64]">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setIsCloudShellOpen((prev) => !prev)}
              aria-expanded={isCloudShellOpen}
              className="inline-flex items-center gap-1 hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
            >
              <Terminal className="h-3 w-3" aria-hidden="true" />
              <span>CloudShell</span>
            </button>
            <span className="hidden items-center gap-1 sm:inline-flex">
              <Wrench className="h-3 w-3" aria-hidden="true" />
              <span>Agent Toolkit for AWS</span>
            </span>
            <span className="hidden sm:inline">Feedback</span>
            <span className="hidden items-center gap-1 md:inline-flex">
              <Smartphone className="h-3 w-3" aria-hidden="true" />
              <span>Console mobile app</span>
            </span>
            <button
              type="button"
              onClick={() => setIsShortcutsOpen(true)}
              className="inline-flex items-center gap-1 text-[#0972d3] hover:text-[#033160] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
            >
              <Keyboard className="h-3 w-3" aria-hidden="true" />
              <span>Shortcuts (?)</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-[#16191f]">
              &copy; 2026, Amazon Web Services, Inc. or its affiliates.
            </span>
            <span>Privacy</span>
            <span>Terms</span>
            <span className="hidden sm:inline">Cookie preferences</span>
          </div>
        </footer>

        <KeyboardShortcutsModal
          isOpen={isShortcutsOpen}
          onClose={() => setIsShortcutsOpen(false)}
        />
      </div>
    </RequireAuth>
  );
}
