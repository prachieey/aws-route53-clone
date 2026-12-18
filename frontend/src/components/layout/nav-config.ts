export interface ConsoleNavItem {
  id: string;
  label: string;
  href: string;
  section: "core" | "features";
  description: string;
}

export const CONSOLE_NAV_ITEMS: readonly ConsoleNavItem[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    href: "/",
    section: "core",
    description: "Route 53 overview and service summary",
  },
  {
    id: "hosted-zones",
    label: "Hosted zones",
    href: "/hosted-zones",
    section: "core",
    description: "Manage public and private DNS hosted zones",
  },
  {
    id: "health-checks",
    label: "Health checks",
    href: "/health-checks",
    section: "features",
    description: "Monitor endpoint health and DNS failover",
  },
  {
    id: "profiles",
    label: "Profiles",
    href: "/profiles",
    section: "features",
    description: "Share DNS configurations across VPCs",
  },
  {
    id: "resolver",
    label: "Resolver",
    href: "/resolver",
    section: "features",
    description: "Hybrid cloud DNS resolution rules and endpoints",
  },
  {
    id: "traffic-policies",
    label: "Traffic policies",
    href: "/traffic-policies",
    section: "features",
    description: "Configure routing policies and traffic flow",
  },
] as const;

export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
