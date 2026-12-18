"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  ChevronDown,
  Copy,
  HelpCircle,
  LayoutGrid,
  Menu,
  Search,
  Settings,
  Sparkles,
  Terminal,
} from "lucide-react";
import { ApiError } from "@/lib/api-client";
import {
  isMultiSessionEnabled,
  setMultiSessionEnabled,
} from "@/lib/session-mode";
import { useToast } from "@/components/ui";
import { useAuth } from "@/features/auth";
import {
  SIGN_IN_CONTEXT_STORAGE_KEY,
  type SignInContextMeta,
} from "@/features/auth/LoginForm";
import { listHostedZones, type HostedZone } from "@/features/hosted-zones";
import { useTheme } from "@/features/theme";
import { CONSOLE_NAV_ITEMS } from "./nav-config";

type ZoneSearchStatus = "idle" | "loading" | "success" | "error";
type OpenPopover =
  | null
  | "services"
  | "notifications"
  | "settings"
  | "regions"
  | "account";

export interface ConsoleHeaderProps {
  onOpenMobileMenu: () => void;
  onToggleHelpPanel?: () => void;
  onOpenShortcuts?: () => void;
  onToggleCloudShell?: () => void;
  isCloudShellOpen?: boolean;
  selectedRegion?: string;
  onSelectRegion?: (regionCode: string) => void;
}

const REGION_GROUPS = [
  {
    group: "United States",
    regions: [
      { name: "N. Virginia", code: "us-east-1" },
      { name: "Ohio", code: "us-east-2" },
      { name: "N. California", code: "us-west-1" },
      { name: "Oregon", code: "us-west-2" },
    ],
  },
  {
    group: "Asia Pacific",
    regions: [
      { name: "Mumbai", code: "ap-south-1" },
      { name: "Osaka", code: "ap-northeast-3" },
      { name: "Seoul", code: "ap-northeast-2" },
      { name: "Singapore", code: "ap-southeast-1" },
      { name: "Sydney", code: "ap-southeast-2" },
      { name: "Tokyo", code: "ap-northeast-1" },
    ],
  },
  {
    group: "Canada",
    regions: [{ name: "Central", code: "ca-central-1" }],
  },
  {
    group: "Europe",
    regions: [
      { name: "Frankfurt", code: "eu-central-1" },
      { name: "Ireland", code: "eu-west-1" },
      { name: "London", code: "eu-west-2" },
      { name: "Paris", code: "eu-west-3" },
      { name: "Stockholm", code: "eu-north-1" },
    ],
  },
  {
    group: "South America",
    regions: [{ name: "São Paulo", code: "sa-east-1" }],
  },
] as const;

const LOCAL_ZONES = [
  { name: "US East (Boston)", code: "us-east-1-bos-1a" },
  { name: "US East (Miami)", code: "us-east-1-mia-1a" },
  { name: "US East (New York)", code: "us-east-1-nyc-1a" },
  { name: "US West (Los Angeles)", code: "us-west-2-lax-1a" },
  { name: "Asia Pacific (Delhi)", code: "ap-south-1-del-1a" },
  { name: "Europe (Hamburg)", code: "eu-central-1-ham-1a" },
] as const;

const ACCOUNT_MENU_LINKS = [
  "Account",
  "Organisation",
  "Service Quotas",
  "Billing and Cost Management",
  "Security credentials",
  "Console mobile app",
  "Agent Toolkit for AWS",
] as const;

function AwsLogoMark() {
  return (
    <svg
      width="34"
      height="21"
      viewBox="0 0 64 38"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-[#16191f] dark:text-white"
    >
      <text
        x="2"
        y="22"
        fill="currentColor"
        fontFamily="Open Sans, Arial, sans-serif"
        fontSize="22"
        fontWeight="700"
        letterSpacing="-0.5"
      >
        aws
      </text>
      <path
        d="M6 27.5C17.5 34.5 38.5 34.8 52.5 27.8"
        stroke="#FF9900"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M48.5 25.5L54.2 27.4L51.4 32.4"
        stroke="#FF9900"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ConsoleHeader({
  onOpenMobileMenu,
  onToggleHelpPanel,
  onToggleCloudShell,
  isCloudShellOpen = false,
  selectedRegion = "us-east-1",
  onSelectRegion,
}: ConsoleHeaderProps) {
  const { user, logout, refreshSession } = useAuth();
  const { theme, setTheme, toggleTheme } = useTheme();
  const toast = useToast();
  const router = useRouter();

  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const [notifTab, setNotifTab] = useState<"recent" | "user" | "aws">("recent");
  const [includeSensitiveEvents, setIncludeSensitiveEvents] = useState(false);
  const [regionTab, setRegionTab] = useState<"regions" | "local-zones">(
    "regions"
  );
  const [settingsLanguage, setSettingsLanguage] = useState("browser-default");
  const [visualModeChoice, setVisualModeChoice] = useState<
    "browser" | "light" | "dark"
  >(theme === "dark" ? "dark" : "light");
  const [multiSessionEnabled, setMultiSessionState] = useState(false);

  const [matchingZones, setMatchingZones] = useState<HostedZone[]>([]);
  const [zoneSearchStatus, setZoneSearchStatus] =
    useState<ZoneSearchStatus>("idle");
  const [zoneSearchError, setZoneSearchError] = useState<string | null>(null);
  const [searchRetryTick, setSearchRetryTick] = useState(0);
  const [signInMeta, setSignInMeta] = useState<SignInContextMeta | null>(null);

  const headerRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchSeqRef = useRef(0);

  useEffect(() => {
    setVisualModeChoice(theme === "dark" ? "dark" : "light");
  }, [theme]);

  useEffect(() => {
    setMultiSessionState(isMultiSessionEnabled());
  }, []);

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(SIGN_IN_CONTEXT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SignInContextMeta>;
        if (parsed.userType === "root" || parsed.userType === "iam") {
          setSignInMeta({
            userType: parsed.userType,
            accountAlias:
              typeof parsed.accountAlias === "string"
                ? parsed.accountAlias
                : undefined,
          });
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }, [user]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!isSearchOpen || !trimmed || !user) {
      searchSeqRef.current += 1;
      setMatchingZones([]);
      setZoneSearchError(null);
      setZoneSearchStatus("idle");
      return;
    }

    const seq = ++searchSeqRef.current;
    setZoneSearchStatus("loading");
    setZoneSearchError(null);

    const timer = setTimeout(() => {
      void listHostedZones({ search: trimmed, page_size: 5 })
        .then((res) => {
          if (seq !== searchSeqRef.current) {
            return;
          }
          setMatchingZones(res.items);
          setZoneSearchError(null);
          setZoneSearchStatus("success");
        })
        .catch((error: unknown) => {
          if (seq !== searchSeqRef.current) {
            return;
          }
          setMatchingZones([]);
          if (error instanceof ApiError && error.status === 401) {
            setZoneSearchError("Your session has expired. Please sign in again.");
            setZoneSearchStatus("error");
            setIsSearchOpen(false);
            void refreshSession();
            return;
          }
          setZoneSearchError(
            error instanceof ApiError
              ? error.message
              : "Unable to search hosted zones. Please try again."
          );
          setZoneSearchStatus("error");
        });
    }, 250);

    return () => {
      clearTimeout(timer);
    };
  }, [searchQuery, isSearchOpen, user, searchRetryTick, refreshSession]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchRef.current &&
        !searchRef.current.contains(event.target as Node)
      ) {
        setIsSearchOpen(false);
      }
      if (
        headerRef.current &&
        !headerRef.current.contains(event.target as Node)
      ) {
        setOpenPopover(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenPopover(null);
        setIsSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const filteredNavItems = searchQuery.trim()
    ? CONSOLE_NAV_ITEMS.filter(
        (item) =>
          item.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
          item.description.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : CONSOLE_NAV_ITEMS;

  const togglePopover = (target: Exclude<OpenPopover, null>) => {
    setOpenPopover((prev) => (prev === target ? null : target));
  };

  const handleLogout = async () => {
    setOpenPopover(null);
    try {
      await logout();
      toast.info("Signed out", "Your console session has been closed.");
    } catch {
      toast.info("Signed out", "Your local session has been cleared.");
    } finally {
      router.replace("/login");
    }
  };

  const handleCopyText = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.info(`Copied ${label}`, value);
    } catch {
      toast.info(label, value);
    }
  };

  const handleVisualModeChange = (mode: "browser" | "light" | "dark") => {
    setVisualModeChoice(mode);
    if (mode === "light") {
      setTheme("light");
    } else if (mode === "dark") {
      setTheme("dark");
    } else {
      const prefersDark =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches;
      setTheme(prefersDark ? "dark" : "light");
    }
  };

  const displayAccountId = user ? user.id.slice(0, 12) : "local-account";

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-30 flex h-[44px] items-center justify-between border-b border-[#d5dbdb] bg-white px-2.5 text-[#16191f] dark:border-[#2a3644] dark:bg-[#0f141a] dark:text-white sm:px-3"
    >
      {/* Left: Mobile toggle, AWS Logo, Services grid, Global Search */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="rounded-[4px] p-1.5 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3] md:hidden"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </button>

        <Link
          href="/hosted-zones"
          aria-label="AWS Route 53 Home"
          className="flex items-center rounded-[4px] px-1.5 py-1 hover:bg-[#f2f3f3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
        >
          <AwsLogoMark />
        </Link>

        {/* Subtle AI Sparkle Icon */}
        <span
          aria-hidden="true"
          className="hidden h-7 w-7 items-center justify-center rounded-[4px] text-[#545b64] sm:inline-flex"
        >
          <Sparkles className="h-3.5 w-3.5" />
        </span>

        {/* Services Switcher (3x3 App Grid) */}
        <div className="relative hidden sm:block">
          <button
            type="button"
            onClick={() => togglePopover("services")}
            aria-label="Services"
            aria-expanded={openPopover === "services"}
            title="Services"
            className={`inline-flex h-7 w-7 items-center justify-center rounded-[4px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3] ${
              openPopover === "services"
                ? "bg-[#eaeded] text-[#16191f]"
                : "text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f]"
            }`}
          >
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
          </button>

          {openPopover === "services" ? (
            <div className="absolute top-full left-0 z-40 mt-1.5 w-76 rounded-[6px] border border-[#d5dbdb] bg-white p-2 text-[#16191f] shadow-[0_4px_16px_rgba(0,7,22,0.14)]">
              <p className="px-2.5 py-1.5 text-[11px] font-bold tracking-wider text-[#545b64] uppercase">
                Networking &amp; Content Delivery
              </p>
              <div className="space-y-0.5">
                {CONSOLE_NAV_ITEMS.map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => setOpenPopover(null)}
                    className="block rounded-[4px] px-2.5 py-1.5 hover:bg-[#f2f8fd]"
                  >
                    <p className="text-[12.5px] font-semibold text-[#16191f]">
                      Route 53 &mdash; {item.label}
                    </p>
                    <p className="text-[11px] text-[#545b64]">
                      {item.description}
                    </p>
                  </Link>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {/* AWS Global Search Bar */}
        <div
          ref={searchRef}
          className="relative ml-1 hidden max-w-[440px] flex-1 md:block"
        >
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#545b64]"
              aria-hidden="true"
            />
            <input
              type="text"
              data-global-search="true"
              value={searchQuery}
              onFocus={() => setIsSearchOpen(true)}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setIsSearchOpen(true);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setIsSearchOpen(false);
                }
              }}
              placeholder="Search"
              aria-label="Global console search"
              className="h-[28px] w-full rounded-[4px] border border-[#d5dbdb] bg-[#fafafa] pr-3 pl-8 text-[12px] text-[#16191f] placeholder:text-[#687078] focus:border-[#0972d3] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0972d3] lg:pr-24"
            />
            <span className="pointer-events-none absolute right-2 hidden items-center gap-1 text-[10px] font-medium text-[#687078] lg:inline-flex">
              <span>[Option+S]</span>
              <Sparkles className="h-3 w-3 text-[#687078]" aria-hidden="true" />
            </span>
          </div>

          {isSearchOpen ? (
            <div className="absolute top-full right-0 left-0 z-40 mt-1 rounded-[6px] border border-[#d5dbdb] bg-white py-1.5 text-[#16191f] shadow-[0_4px_16px_rgba(0,7,22,0.14)]">
              {searchQuery.trim() ? (
                <div className="border-b border-[#eaeded] pb-1.5">
                  <p className="px-3 py-1 text-[11px] font-bold tracking-wider text-[#545b64] uppercase">
                    Hosted Zones
                  </p>
                  {zoneSearchStatus === "loading" ? (
                    <p className="px-3 py-1.5 text-[12px] text-[#545b64]">
                      Searching hosted zones...
                    </p>
                  ) : zoneSearchStatus === "error" ? (
                    <div
                      role="alert"
                      className="flex items-center justify-between gap-2 px-3 py-1.5 text-[12px]"
                    >
                      <span className="text-[#d13212]">
                        {zoneSearchError ??
                          "Unable to search hosted zones. Please try again."}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSearchRetryTick((prev) => prev + 1)}
                        className="shrink-0 rounded border border-[#879596] px-2 py-0.5 text-[11px] font-semibold text-[#16191f] hover:bg-[#f2f3f3] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0972d3]"
                      >
                        Retry
                      </button>
                    </div>
                  ) : zoneSearchStatus === "success" &&
                    matchingZones.length === 0 ? (
                    <p className="px-3 py-1.5 text-[12px] text-[#545b64]">
                      No matching hosted zones.
                    </p>
                  ) : (
                    matchingZones.map((zone) => (
                      <button
                        key={zone.id}
                        type="button"
                        onClick={() => {
                          setIsSearchOpen(false);
                          setSearchQuery("");
                          router.push(
                            `/hosted-zones/${encodeURIComponent(zone.id)}`
                          );
                        }}
                        className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[12.5px] hover:bg-[#f2f8fd]"
                      >
                        <span className="truncate font-semibold text-[#0972d3]">
                          {zone.name}
                        </span>
                        <span className="shrink-0 pl-3 font-mono text-[11px] text-[#545b64]">
                          {zone.zone_type} · {zone.record_count} rec
                        </span>
                      </button>
                    ))
                  )}
                </div>
              ) : null}

              <p className="px-3 py-1 text-[11px] font-bold tracking-wider text-[#545b64] uppercase">
                Route 53 Console Navigation
              </p>
              {filteredNavItems.length === 0 ? (
                <p className="px-3 py-2 text-[12px] text-[#545b64]">
                  No matching Route 53 features.
                </p>
              ) : (
                filteredNavItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setIsSearchOpen(false);
                      setSearchQuery("");
                      router.push(item.href);
                    }}
                    className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[12.5px] hover:bg-[#f2f8fd]"
                  >
                    <span className="font-semibold text-[#16191f]">
                      {item.label}
                    </span>
                    <span className="truncate pl-3 text-[11px] text-[#545b64]">
                      {item.description}
                    </span>
                  </button>
                ))
              )}
            </div>
          ) : null}
        </div>
      </div>

      {/* Right: CloudShell, Notifications, Help, Settings, Regions, Account Menu */}
      <div className="flex items-center gap-0.5">
        <div className="flex items-center gap-0.5 pr-1">
          {/* CloudShell */}
          <button
            type="button"
            title="CloudShell"
            aria-label="Toggle CloudShell"
            aria-expanded={isCloudShellOpen}
            onClick={() => onToggleCloudShell?.()}
            className={`hidden rounded-[4px] p-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3] sm:inline-flex ${
              isCloudShellOpen
                ? "bg-[#eaeded] text-[#16191f]"
                : "text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f]"
            }`}
          >
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {/* Notifications Popover */}
          <div className="relative hidden lg:block">
            <button
              type="button"
              title="Notifications"
              aria-label="Notifications"
              aria-haspopup="dialog"
              aria-expanded={openPopover === "notifications"}
              onClick={() => togglePopover("notifications")}
              className={`inline-flex rounded-[4px] p-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3] ${
                openPopover === "notifications"
                  ? "bg-[#eaeded] text-[#16191f]"
                  : "text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f]"
              }`}
            >
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            {openPopover === "notifications" ? (
              <div
                role="dialog"
                aria-label="Notifications"
                className="absolute top-full right-0 z-40 mt-1.5 w-[340px] rounded-[8px] border border-[#d5dbdb] bg-white text-[#16191f] shadow-[0_6px_24px_rgba(0,7,22,0.16)]"
              >
                <div className="flex items-center justify-between px-4 pt-3.5 pb-2">
                  <h2 className="text-[15px] font-bold text-[#16191f]">
                    Notifications
                  </h2>
                  <span className="text-[12px] text-[#414d5c] underline underline-offset-2">
                    Notification centre
                  </span>
                </div>

                <div
                  role="tablist"
                  aria-label="Notification categories"
                  className="flex items-center gap-4 border-b border-[#eaeded] px-4 text-[12px]"
                >
                  {(
                    [
                      { id: "recent", label: "Most recent" },
                      { id: "user", label: "User configured" },
                      { id: "aws", label: "AWS managed" },
                    ] as const
                  ).map((tab) => {
                    const active = notifTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setNotifTab(tab.id)}
                        className={`border-b-2 pb-2 transition-colors ${
                          active
                            ? "border-[#16191f] font-bold text-[#16191f]"
                            : "border-transparent text-[#545b64] hover:text-[#16191f]"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <div className="min-h-[168px] space-y-3 px-4 py-3.5 text-[12px] leading-4">
                  {notifTab === "user" ? (
                    <p className="text-[#545b64]">
                      No user-configured notifications.
                    </p>
                  ) : (
                    <>
                      <div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-bold text-[#16191f]">
                            AWS Health Event
                          </span>
                          <span className="shrink-0 text-[11px] text-[#545b64]">
                            6 hours ago
                          </span>
                        </div>
                        <p className="mt-1 text-[#414d5c]">
                          Health Event: AWS ACCOUNT CUSTOMER VERIFICATION
                          SUCCESS in {selectedRegion} on your Route 53 account.
                        </p>
                      </div>

                      {includeSensitiveEvents ? (
                        <div className="border-t border-[#eaeded] pt-2.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-bold text-[#16191f]">
                              Security &amp; Session Event
                            </span>
                            <span className="shrink-0 text-[11px] text-[#545b64]">
                              Just now
                            </span>
                          </div>
                          <p className="mt-1 text-[#414d5c]">
                            Active HttpOnly session verified for{" "}
                            {user?.email ?? "local account"}.
                          </p>
                        </div>
                      ) : null}
                    </>
                  )}
                </div>

                <div className="border-t border-[#eaeded] px-4 py-2.5">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] text-[#16191f]">
                    <input
                      type="checkbox"
                      checked={includeSensitiveEvents}
                      onChange={(event) =>
                        setIncludeSensitiveEvents(event.target.checked)
                      }
                      className="h-3.5 w-3.5 rounded border-[#879596] accent-[#0972d3]"
                    />
                    <span>Include sensitive events</span>
                  </label>
                </div>
              </div>
            ) : null}
          </div>

          {/* Help Panel */}
          <button
            type="button"
            title="Help & Documentation"
            aria-label="Toggle help panel"
            onClick={() => onToggleHelpPanel?.()}
            className="hidden rounded-[4px] p-1.5 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3] lg:inline-flex"
          >
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {/* Settings Gear Popover (Current user settings) */}
          <div className="relative">
            <button
              type="button"
              title="Settings"
              aria-label="User settings"
              aria-haspopup="dialog"
              aria-expanded={openPopover === "settings"}
              onClick={() => togglePopover("settings")}
              className={`rounded-[4px] p-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3] ${
                openPopover === "settings"
                  ? "bg-[#eaeded] text-[#16191f]"
                  : "text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f]"
              }`}
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            {openPopover === "settings" ? (
              <div
                role="dialog"
                aria-label="Current user settings"
                className="absolute top-full right-0 z-40 mt-1.5 w-[264px] rounded-[8px] border border-[#d5dbdb] bg-white p-4 text-[#16191f] shadow-[0_6px_24px_rgba(0,7,22,0.16)]"
              >
                <h2 className="text-[15px] font-bold text-[#16191f]">
                  Current user settings
                </h2>

                <div className="mt-3">
                  <label
                    htmlFor="console-settings-language"
                    className="block text-[12px] font-bold text-[#16191f]"
                  >
                    Language
                  </label>
                  <div className="relative mt-1">
                    <select
                      id="console-settings-language"
                      value={settingsLanguage}
                      onChange={(event) =>
                        setSettingsLanguage(event.target.value)
                      }
                      className="h-[32px] w-full appearance-none rounded-[4px] border border-[#879596] bg-white pr-8 pl-2.5 text-[12.5px] text-[#16191f] focus:border-[#0972d3] focus:outline-none"
                    >
                      <option value="browser-default">Browser default</option>
                      <option value="en-US">English (US)</option>
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#545b64]"
                      aria-hidden="true"
                    />
                  </div>
                </div>

                <fieldset className="mt-3.5 space-y-1.5">
                  <legend className="text-[12px] font-bold text-[#16191f]">
                    Visual mode -{" "}
                    <span className="font-normal italic">beta</span>
                  </legend>
                  {(
                    [
                      { id: "browser", label: "Browser default" },
                      { id: "light", label: "Light" },
                      { id: "dark", label: "Dark" },
                    ] as const
                  ).map((opt) => (
                    <label
                      key={opt.id}
                      className="flex cursor-pointer items-center gap-2 text-[12.5px] text-[#16191f]"
                    >
                      <input
                        type="radio"
                        name="console-visual-mode"
                        value={opt.id}
                        checked={visualModeChoice === opt.id}
                        onChange={() => handleVisualModeChange(opt.id)}
                        className="h-3.5 w-3.5 accent-[#0972d3]"
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </fieldset>

                <div className="mt-3.5">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenPopover(null);
                      toast.info(
                        "User settings",
                        "Language and visual mode preferences are saved locally."
                      );
                    }}
                    className="text-[12.5px] text-[#16191f] underline underline-offset-2 hover:text-[#0972d3]"
                  >
                    See all user settings
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* Regions / Global Dropdown Popover */}
        <div className="relative hidden border-l border-[#eaeded] pl-1 sm:block">
          <button
            type="button"
            aria-label="Region selector"
            aria-haspopup="dialog"
            aria-expanded={openPopover === "regions"}
            onClick={() => togglePopover("regions")}
            className={`inline-flex h-8 items-center gap-1 rounded-[4px] px-2 text-[12px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3] ${
              openPopover === "regions"
                ? "bg-[#eaeded] text-[#16191f]"
                : "text-[#16191f] hover:bg-[#f2f3f3]"
            }`}
          >
            <span>Global</span>
            <ChevronDown className="h-3 w-3 text-[#545b64]" aria-hidden="true" />
          </button>

          {openPopover === "regions" ? (
            <div
              role="dialog"
              aria-label="AWS Regions"
              className="absolute top-full right-0 z-40 mt-1.5 w-[276px] rounded-[8px] border border-[#d5dbdb] bg-white text-[#16191f] shadow-[0_6px_24px_rgba(0,7,22,0.16)]"
            >
              {/* Tabs */}
              <div
                role="tablist"
                aria-label="Region categories"
                className="flex items-center gap-5 border-b border-[#eaeded] px-4 pt-3 text-[12.5px]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={regionTab === "regions"}
                  onClick={() => setRegionTab("regions")}
                  className={`border-b-2 pb-2 ${
                    regionTab === "regions"
                      ? "border-[#16191f] font-bold text-[#16191f]"
                      : "border-transparent text-[#545b64] hover:text-[#16191f]"
                  }`}
                >
                  Regions
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={regionTab === "local-zones"}
                  onClick={() => setRegionTab("local-zones")}
                  className={`border-b-2 pb-2 ${
                    regionTab === "local-zones"
                      ? "border-[#16191f] font-bold text-[#16191f]"
                      : "border-transparent text-[#545b64] hover:text-[#16191f]"
                  }`}
                >
                  Local Zones
                </button>
              </div>

              {/* Scrollable List */}
              <div className="max-h-[300px] overflow-y-auto px-3 py-2 text-[12px]">
                {regionTab === "regions" ? (
                  <div className="space-y-2.5">
                    {REGION_GROUPS.map((section) => (
                      <div key={section.group}>
                        <p className="px-1.5 py-1 text-[11.5px] font-bold text-[#16191f]">
                          {section.group}
                        </p>
                        <div className="divide-y divide-[#eaeded]">
                          {section.regions.map((reg) => {
                            const isSelected = selectedRegion === reg.code;
                            return (
                              <button
                                key={reg.code}
                                type="button"
                                onClick={() => {
                                  onSelectRegion?.(reg.code);
                                  setOpenPopover(null);
                                  toast.info(
                                    "Region context updated",
                                    `${reg.name} (${reg.code}) — Route 53 remains Global.`
                                  );
                                }}
                                className={`flex w-full items-center justify-between px-1.5 py-1.5 text-left transition-colors hover:bg-[#f2f8fd] ${
                                  isSelected
                                    ? "bg-[#f2f8fd] font-bold text-[#0972d3]"
                                    : "text-[#414d5c]"
                                }`}
                              >
                                <span>{reg.name}</span>
                                <span className="font-mono text-[11.5px] text-[#545b64]">
                                  {reg.code}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                    <p className="px-1.5 pt-1 text-[11.5px] leading-4 text-[#414d5c] underline">
                      There are 18 Regions that are not enabled for this account
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#eaeded]">
                    {LOCAL_ZONES.map((lz) => (
                      <button
                        key={lz.code}
                        type="button"
                        onClick={() => {
                          onSelectRegion?.(lz.code);
                          setOpenPopover(null);
                          toast.info("Local Zone selected", `${lz.name} (${lz.code})`);
                        }}
                        className="flex w-full items-center justify-between px-1.5 py-1.5 text-left text-[#414d5c] hover:bg-[#f2f8fd]"
                      >
                        <span>{lz.name}</span>
                        <span className="font-mono text-[11px] text-[#545b64]">
                          {lz.code}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between border-t border-[#eaeded] px-4 py-2.5 text-[11.5px] text-[#16191f]">
                <button
                  type="button"
                  onClick={() => setOpenPopover(null)}
                  className="underline hover:text-[#0972d3]"
                >
                  Manage Regions
                </button>
                <button
                  type="button"
                  onClick={() => setOpenPopover(null)}
                  className="underline hover:text-[#0972d3]"
                >
                  Manage local zones
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Full AWS Account Popover */}
        {user ? (
          <div className="relative border-l border-[#eaeded] pl-1.5">
            <button
              type="button"
              aria-label="Account menu"
              aria-haspopup="menu"
              aria-expanded={openPopover === "account"}
              onClick={() => togglePopover("account")}
              className={`inline-flex h-8 items-center gap-1.5 rounded-[4px] px-2 text-[12px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3] ${
                openPopover === "account"
                  ? "bg-[#eaeded] text-[#16191f]"
                  : "text-[#16191f] hover:bg-[#f2f3f3]"
              }`}
            >
              <span className="flex flex-col items-end leading-tight">
                <span className="max-w-40 truncate text-[11.5px] font-bold text-[#16191f]">
                  {user.full_name}
                </span>
                <span className="hidden max-w-40 truncate text-[10px] font-normal text-[#545b64] sm:block">
                  {signInMeta?.accountAlias || user.email}
                </span>
              </span>
              <ChevronDown
                className="h-3 w-3 text-[#545b64]"
                aria-hidden="true"
              />
            </button>

            {openPopover === "account" ? (
              <div
                role="menu"
                aria-label="Account menu"
                className="absolute top-full right-0 z-40 mt-1.5 w-[268px] rounded-[8px] border border-[#d5dbdb] bg-white p-4 text-[#16191f] shadow-[0_6px_24px_rgba(0,7,22,0.16)]"
              >
                {/* Account Metadata */}
                <div className="space-y-2.5 border-b border-[#eaeded] pb-3 text-[12px]">
                  <div>
                    <p className="font-bold text-[#16191f]">Account ID</p>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText("Account ID", displayAccountId)
                      }
                      className="mt-0.5 inline-flex items-center gap-1.5 font-mono text-[12px] text-[#414d5c] hover:text-[#0972d3]"
                    >
                      <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{displayAccountId}</span>
                    </button>
                  </div>

                  <div>
                    <p className="font-bold text-[#16191f]">Account name</p>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText("Account name", user.full_name)
                      }
                      className="mt-0.5 inline-flex items-center gap-1.5 text-[12.5px] text-[#414d5c] hover:text-[#0972d3]"
                    >
                      <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{user.full_name}</span>
                    </button>
                    <p className="mt-0.5 truncate text-[11px] text-[#545b64]">
                      {user.email}
                    </p>
                  </div>

                  <div>
                    <p className="font-bold text-[#16191f]">Account colour</p>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[#545b64]">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full bg-[#c9d1d9]"
                        aria-hidden="true"
                      />
                      <span>Unset</span>
                    </div>
                  </div>
                </div>

                {/* Account Links */}
                <div className="space-y-0.5 border-b border-[#eaeded] py-2.5 text-[12.5px]">
                  {ACCOUNT_MENU_LINKS.map((label) => (
                    <button
                      key={label}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenPopover(null);
                        toast.info(
                          label,
                          "This AWS account management section is outside the Route 53 sandbox scope."
                        );
                      }}
                      className="block w-full rounded-[4px] px-1.5 py-1 text-left text-[#16191f] hover:bg-[#f2f8fd]"
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      toggleTheme();
                    }}
                    className="block w-full rounded-[4px] px-1.5 py-1 text-left text-[#16191f] hover:bg-[#f2f8fd]"
                  >
                    {theme === "dark"
                      ? "Switch to Light theme"
                      : "Switch to Dark theme"}
                  </button>
                </div>

                {/* Multi-session + Sign out */}
                <div className="space-y-2.5 pt-3">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const next = setMultiSessionEnabled(!multiSessionEnabled);
                      setMultiSessionState(next);
                      toast.info(
                        next
                          ? "Multi-session support enabled"
                          : "Multi-session support disabled",
                        next
                          ? "Each browser tab now uses an isolated session slot."
                          : "All tabs now share a single session."
                      );
                    }}
                    className="h-[32px] w-full rounded-[4px] border border-[#879596] bg-white px-3 text-[12px] font-semibold text-[#16191f] transition-colors hover:bg-[#fafafa]"
                  >
                    {multiSessionEnabled
                      ? "Turn off multi-session support"
                      : "Turn on multi-session support"}
                  </button>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        void handleLogout();
                      }}
                      className="h-[30px] rounded-[4px] bg-[#16191f] px-4 text-[12px] font-bold text-white transition-colors hover:bg-[#2b313a]"
                    >
                      Sign out
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </header>
  );
}
