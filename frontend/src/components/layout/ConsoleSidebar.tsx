"use client";

import { useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { useFocusTrap } from "@/lib/focus-trap";
import { CONSOLE_NAV_ITEMS, isNavItemActive } from "./nav-config";

export interface ConsoleSidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

export function ConsoleSidebar({
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
}: ConsoleSidebarProps) {
  const pathname = usePathname();
  const mobileDrawerRef = useRef<HTMLElement>(null);

  useFocusTrap(mobileDrawerRef, isMobileOpen, onCloseMobile);

  const renderNavList = (collapsed: boolean, onItemClick?: () => void) => (
    <ul className="space-y-0.5 py-2" role="list">
      {CONSOLE_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = isNavItemActive(pathname, item.href);

        return (
          <li key={item.id}>
            <Link
              href={item.href}
              onClick={onItemClick}
              aria-current={active ? "page" : undefined}
              title={collapsed ? item.label : undefined}
              className={`group flex items-center gap-3 border-l-3 px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0972d3] ${
                active
                  ? "border-[#0972d3] bg-[#f2f8fd] font-semibold text-[#0972d3]"
                  : "border-transparent text-[#16191f] hover:bg-[#f2f3f3] hover:text-[#16191f]"
              } ${collapsed ? "justify-center px-2" : ""}`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active
                    ? "text-[#0972d3]"
                    : "text-[#545b64] group-hover:text-[#16191f]"
                }`}
                aria-hidden="true"
              />
              {collapsed ? (
                <span className="sr-only">{item.label}</span>
              ) : (
                <span className="truncate">{item.label}</span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        aria-label="Route 53 navigation"
        className={`hidden shrink-0 flex-col border-r border-[#d5dbdb] bg-white transition-[width] duration-150 md:flex ${
          isCollapsed ? "w-14" : "w-60"
        }`}
      >
        <div
          className={`flex h-11 items-center border-b border-[#eaeded] px-3 ${
            isCollapsed ? "justify-center" : "justify-between"
          }`}
        >
          {!isCollapsed ? (
            <span className="text-xs font-bold tracking-wide text-[#545b64] uppercase">
              Route 53
            </span>
          ) : null}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-expanded={!isCollapsed}
            aria-label={
              isCollapsed
                ? "Expand navigation sidebar"
                : "Collapse navigation sidebar"
            }
            className="rounded p-1 text-[#545b64] hover:bg-[#f2f3f3] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
          >
            {isCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto">
          {renderNavList(isCollapsed)}
        </nav>
      </aside>

      {/* Mobile slide-over drawer */}
      {isMobileOpen ? (
        <div
          className="fixed inset-0 z-40 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            data-testid="mobile-drawer-backdrop"
            className="fixed inset-0 bg-[#16191f]/50"
            aria-hidden="true"
            onClick={onCloseMobile}
          />
          <aside
            ref={mobileDrawerRef}
            tabIndex={-1}
            className="relative z-10 flex w-64 max-w-[80vw] flex-col bg-white shadow-xl focus:outline-none"
          >
            <div className="flex h-12 items-center justify-between border-b border-[#eaeded] px-4">
              <span className="text-sm font-bold text-[#16191f]">
                Route 53 Navigation
              </span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="rounded p-1 text-[#545b64] hover:bg-[#f2f3f3] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto">
              {renderNavList(false, onCloseMobile)}
            </nav>
          </aside>
        </div>
      ) : null}
    </>
  );
}
