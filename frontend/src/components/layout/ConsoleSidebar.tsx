"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, ChevronLeft, ChevronRight, Menu, X } from "lucide-react";
import { useFocusTrap } from "@/lib/focus-trap";
import { isNavItemActive } from "./nav-config";

export interface ConsoleSidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

interface SidebarGroup {
  id: string;
  label: string;
  items: readonly {
    label: string;
    href: string;
    badge?: string;
  }[];
}

const TOP_LINKS = [
  { label: "Dashboard", href: "/" },
  { label: "Hosted zones", href: "/hosted-zones" },
  { label: "Health checks", href: "/health-checks" },
  { label: "Profiles", href: "/profiles" },
] as const;

const SIDEBAR_GROUPS: readonly SidebarGroup[] = [
  {
    id: "global-resolver",
    label: "Global Resolver",
    items: [
      { label: "Global resolvers", href: "/resolver", badge: "New" },
      { label: "Shared DNS views", href: "/resolver", badge: "New" },
    ],
  },
  {
    id: "vpc-resolver",
    label: "VPC Resolver",
    items: [
      { label: "Resolver", href: "/resolver" },
      { label: "Inbound endpoints", href: "/resolver" },
      { label: "Outbound endpoints", href: "/resolver" },
      { label: "Rules", href: "/resolver" },
      { label: "Query logging", href: "/resolver" },
      { label: "Outposts", href: "/resolver" },
    ],
  },
  {
    id: "domains",
    label: "Domains",
    items: [
      { label: "Registered domains", href: "/hosted-zones" },
      { label: "Requests", href: "/hosted-zones" },
    ],
  },
  {
    id: "ip-based-routing",
    label: "IP-based routing",
    items: [{ label: "CIDR collections", href: "/traffic-policies" }],
  },
  {
    id: "traffic-flow",
    label: "Traffic flow",
    items: [
      { label: "Traffic policies", href: "/traffic-policies" },
      { label: "Policy records", href: "/traffic-policies" },
    ],
  },
];

const FOOTER_LINKS = [
  { label: "DNS Firewall", href: "/resolver" },
  { label: "Application Recovery Controller", href: "/health-checks" },
] as const;

function SidebarNavContent({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}) {
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const toggleGroup = (id: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <nav aria-label="Route 53 sidebar" className="flex-1 overflow-y-auto py-2 text-[12.5px]">
      {/* Primary Route 53 Links */}
      <ul className="space-y-0.5 px-2">
        {TOP_LINKS.map((item) => {
          const active = isNavItemActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={`block rounded-[4px] px-2.5 py-1 leading-[18px] transition-colors ${
                  active
                    ? "font-bold text-[#0972d3]"
                    : "font-normal text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f]"
                }`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>

      {/* Collapsible Route 53 Sections */}
      <div className="mt-2 space-y-1.5 px-2">
        {SIDEBAR_GROUPS.map((group) => {
          const isGroupCollapsed = Boolean(collapsedGroups[group.id]);
          return (
            <div key={group.id}>
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={!isGroupCollapsed}
                className="flex w-full items-center gap-1 rounded-[4px] px-1 py-1 text-left text-[12px] font-bold text-[#16191f] hover:bg-[#f2f3f3]"
              >
                {isGroupCollapsed ? (
                  <ChevronRight className="h-3 w-3 shrink-0 text-[#414d5c]" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3 w-3 shrink-0 text-[#414d5c]" aria-hidden="true" />
                )}
                <span>{group.label}</span>
              </button>

              {!isGroupCollapsed ? (
                <ul className="mt-0.5 space-y-0.5 pl-4">
                  {group.items.map((item, idx) => {
                    const isPrimaryMatch =
                      (item.label === "Traffic policies" &&
                        isNavItemActive(pathname, "/traffic-policies")) ||
                      (item.label === "Resolver" &&
                        isNavItemActive(pathname, "/resolver"));
                    return (
                      <li key={`${group.id}-${item.label}-${idx}`}>
                        <Link
                          href={item.href}
                          onClick={onNavigate}
                          aria-current={isPrimaryMatch ? "page" : undefined}
                          className={`flex items-center gap-1.5 rounded-[4px] px-2 py-0.5 leading-[18px] transition-colors ${
                            isPrimaryMatch
                              ? "font-bold text-[#0972d3]"
                              : "text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f]"
                          }`}
                        >
                          <span>{item.label}</span>
                          {item.badge ? (
                            <span className="rounded-[3px] bg-[#e6f2ff] px-1 py-0 text-[10px] font-bold text-[#0972d3]">
                              {item.badge}
                            </span>
                          ) : null}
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

      {/* Divider + Bottom Links */}
      <div className="my-2.5 border-t border-[#eaeded]" />
      <ul className="space-y-0.5 px-2">
        {FOOTER_LINKS.map((item) => (
          <li key={item.label}>
            <Link
              href={item.href}
              onClick={onNavigate}
              className="block rounded-[4px] px-2.5 py-1 leading-[18px] text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f]"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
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

  return (
    <>
      {/* Desktop collapsible sidebar matching AWS Route 53 Console */}
      <aside
        aria-label="Route 53 navigation"
        className={`hidden shrink-0 flex-col border-r border-[#eaeded] bg-white transition-[width] duration-150 md:flex ${
          isCollapsed ? "w-10" : "w-[216px]"
        }`}
      >
        {isCollapsed ? (
          <div className="flex flex-col items-center py-2.5">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-expanded={false}
              aria-label="Expand navigation sidebar"
              className="rounded-[4px] p-1.5 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-4 pt-3 pb-1.5">
              <span className="text-[14px] leading-5 font-bold text-[#16191f]">
                Route 53
              </span>
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-expanded={true}
                aria-label="Collapse navigation sidebar"
                className="rounded-[4px] p-1 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <SidebarNavContent pathname={pathname} />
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
            className="fixed inset-0 bg-[#000716]/45"
            aria-hidden="true"
            onClick={onCloseMobile}
          />
          <aside
            ref={mobileDrawerRef}
            tabIndex={-1}
            className="relative z-10 flex w-64 max-w-[82vw] flex-col bg-white shadow-xl focus:outline-none"
          >
            <div className="flex items-center justify-between border-b border-[#eaeded] px-4 py-3">
              <span className="text-[15px] leading-5 font-bold text-[#16191f]">
                Route 53
              </span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="rounded-[4px] p-1 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <SidebarNavContent pathname={pathname} onNavigate={onCloseMobile} />
          </aside>
        </div>
      ) : null}
    </>
  );
}
