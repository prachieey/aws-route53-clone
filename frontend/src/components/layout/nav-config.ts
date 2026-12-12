import {
  Activity,
  GitBranch,
  Globe,
  LayoutDashboard,
  Network,
  Shield,
  type LucideIcon,
} from "lucide-react";

export interface ConsoleNavItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  description: string;
}

export const CONSOLE_NAV_ITEMS: readonly ConsoleNavItem[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    href: "/",
    icon: LayoutDashboard,
    description: "Route 53 overview and service summary",
  },
  {
    id: "hosted-zones",
    label: "Hosted Zones",
    href: "/hosted-zones",
    icon: Globe,
    description: "Manage public and private DNS hosted zones",
  },
  {
    id: "traffic-policies",
    label: "Traffic Policies",
    href: "/traffic-policies",
    icon: GitBranch,
    description: "Configure routing policies and traffic flow",
  },
  {
    id: "health-checks",
    label: "Health Checks",
    href: "/health-checks",
    icon: Activity,
    description: "Monitor endpoint health and DNS failover",
  },
  {
    id: "resolver",
    label: "Resolver",
    href: "/resolver",
    icon: Network,
    description: "Hybrid cloud DNS resolution rules and endpoints",
  },
  {
    id: "profiles",
    label: "Profiles",
    href: "/profiles",
    icon: Shield,
    description: "Share DNS configurations across VPCs",
  },
] as const;

export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
