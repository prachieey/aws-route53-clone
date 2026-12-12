export interface ShortcutDefinition {
  id: string;
  keys: readonly string[];
  description: string;
  category: "Navigation" | "Search & Focus" | "Actions" | "Console";
}

export const SHORTCUT_EVENTS = {
  CREATE: "route53:shortcut:create",
  REFRESH: "route53:shortcut:refresh",
  IMPORT_BIND: "route53:shortcut:import-bind",
} as const;

export const KEYBOARD_SHORTCUTS: readonly ShortcutDefinition[] = [
  {
    id: "nav-dashboard",
    keys: ["g", "d"],
    description: "Go to Dashboard",
    category: "Navigation",
  },
  {
    id: "nav-hosted-zones",
    keys: ["g", "h"],
    description: "Go to Hosted Zones",
    category: "Navigation",
  },
  {
    id: "nav-health-checks",
    keys: ["g", "c"],
    description: "Go to Health Checks",
    category: "Navigation",
  },
  {
    id: "nav-traffic-policies",
    keys: ["g", "t"],
    description: "Go to Traffic Policies",
    category: "Navigation",
  },
  {
    id: "nav-resolver",
    keys: ["g", "r"],
    description: "Go to Resolver",
    category: "Navigation",
  },
  {
    id: "nav-profiles",
    keys: ["g", "p"],
    description: "Go to Profiles",
    category: "Navigation",
  },
  {
    id: "focus-page-search",
    keys: ["/"],
    description: "Focus table search input",
    category: "Search & Focus",
  },
  {
    id: "focus-global-search",
    keys: ["Alt", "S"],
    description: "Focus global AWS console search",
    category: "Search & Focus",
  },
  {
    id: "action-create",
    keys: ["c"],
    description: "Create hosted zone or DNS record",
    category: "Actions",
  },
  {
    id: "action-refresh",
    keys: ["r"],
    description: "Refresh active resource table",
    category: "Actions",
  },
  {
    id: "action-import",
    keys: ["i"],
    description: "Open BIND zone file import (on zone detail)",
    category: "Actions",
  },
  {
    id: "console-theme",
    keys: ["Shift", "D"],
    description: "Toggle light / dark mode",
    category: "Console",
  },
  {
    id: "console-shortcuts",
    keys: ["?"],
    description: "Open or close keyboard shortcuts help",
    category: "Console",
  },
  {
    id: "console-escape",
    keys: ["Esc"],
    description: "Close active modal or menu",
    category: "Console",
  },
] as const;

export const SHORTCUT_CATEGORIES: readonly ShortcutDefinition["category"][] = [
  "Navigation",
  "Search & Focus",
  "Actions",
  "Console",
] as const;
