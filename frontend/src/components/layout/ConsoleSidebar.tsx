"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, ChevronRight, Menu, X } from "lucide-react";
import { useFocusTrap } from "@/lib/focus-trap";
import {
  CONSOLE_NAV_ITEMS,
  isNavItemActive,
  type ConsoleNavItem,
} from "./nav-config";

export interface ConsoleSidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

interface SidebarSectionGroup {
  heading?: string;
  itemIds: readonly string[];
}

const SIDEBAR_GROUPS: readonly SidebarSectionGroup[] = [
  { itemIds: ["dashboard"] },
  { heading: "DNS management", itemIds: ["hosted-zones"] },
  { heading: "Traffic management", itemIds: ["traffic-policies"] },
  { heading: "Availability monitoring", itemIds: ["health-checks"] },
  { heading: "Resolver", itemIds: ["resolver", "profiles"] },
];

export function ConsoleSidebar({
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
}: ConsoleSidebarProps) {
  const pathname = usePathname();
  const mobileDrawerRef = useRef<HTMLElement>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});

  useFocusTrap(mobileDrawerRef, isMobileOpen, onCloseMobile);

  const itemsById = new Map<string, ConsoleNavItem>(
    CONSOLE_NAV_ITEMS.map((item) => [item.id, item])
  );

  const toggleGroup = (heading: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [heading]: !prev[heading] }));
  };

  const renderNavSections = (onItemClick?: () => void) => (
    <div className="py-2">
      {SIDEBAR_GROUPS.map((group, groupIndex) => {
        const groupItems = group.itemIds
          .map((id) => itemsById.get(id))
          .filter((item): item is ConsoleNavItem => Boolean(item));
        const isGroupCollapsed = group.heading
          ? Boolean(collapsedGroups[group.heading])
          : false;

        return (
          <div key={group.heading ?? `group-${groupIndex}`}>
            {groupIndex > 0 ? (
              <div className="mx-5 my-2.5 border-t border-[#e9ebed]" />
            ) : null}

            {group.heading ? (
              <button
                type="button"
                onClick={() => toggleGroup(group.heading!)}
                aria-expanded={!isGroupCollapsed}
                className="flex w-full items-center gap-1.5 px-4 py-1 text-left text-[13px] leading-5 font-bold text-[#414d5c] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0972d3]"
              >
                {isGroupCollapsed ? (
                  <ChevronRight
                    className="h-3.5 w-3.5 shrink-0 text-[#545b64]"
                    aria-hidden="true"
                  />
                ) : (
                  <ChevronDown
                    className="h-3.5 w-3.5 shrink-0 text-[#545b64]"
                    aria-hidden="true"
                  />
                )}
                <span className="truncate">{group.heading}</span>
              </button>
            ) : null}

            {!isGroupCollapsed ? (
              <ul
                className={group.heading ? "mt-0.5 space-y-0.5" : "space-y-0.5"}
                role="list"
              >
                {groupItems.map((item) => {
                  const active = isNavItemActive(pathname, item.href);

                  return (
                    <li key={item.id}>
                      <Link
                        href={item.href}
                        onClick={onItemClick}
                        aria-current={active ? "page" : undefined}
                        className={`block border-l-[3px] py-1.5 pr-4 text-[13px] leading-5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0972d3] ${
                          group.heading ? "pl-[30px]" : "pl-[17px]"
                        } ${
                          active
                            ? "border-[#0972d3] bg-[#f2f8fd] font-bold text-[#0972d3]"
                            : "border-transparent font-normal text-[#16191f] hover:bg-[#f2f3f3] hover:text-[#0972d3]"
                        }`}
                      >
                        <span className="truncate">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        );
      })}
    </div>
  );

  return (
    <>
      {/* Desktop collapsible sidebar (Cloudscape SideNavigation pattern) */}
      <aside
        aria-label="Route 53 navigation"
        className={`hidden shrink-0 flex-col border-r border-[#d5dbdb] bg-white transition-[width] duration-150 md:flex ${
          isCollapsed ? "w-11" : "w-[260px]"
        }`}
      >
        {isCollapsed ? (
          <div className="flex flex-col items-center py-3">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-expanded={false}
              aria-label="Expand navigation sidebar"
              className="rounded-[6px] p-1.5 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#000716] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-[#e9ebed] px-5 py-3.5">
              <span className="text-[18px] leading-6 font-bold tracking-[-0.01em] text-[#000716]">
                Route 53
              </span>
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-expanded={true}
                aria-label="Collapse navigation sidebar"
                className="rounded-[6px] p-1 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#000716] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto">{renderNavSections()}</nav>
          </>
        )}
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
            className="fixed inset-0 bg-[#000716]/50"
            aria-hidden="true"
            onClick={onCloseMobile}
          />
          <aside
            ref={mobileDrawerRef}
            tabIndex={-1}
            className="relative z-10 flex w-64 max-w-[82vw] flex-col bg-white shadow-xl focus:outline-none"
          >
            <div className="flex items-center justify-between border-b border-[#e9ebed] px-5 py-3.5">
              <span className="text-[18px] leading-6 font-bold text-[#000716]">
                Route 53
              </span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="rounded-[6px] p-1 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#000716] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto">
              {renderNavSections(onCloseMobile)}
            </nav>
          </aside>
        </div>
      ) : null}
    </>
  );
}
