"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  HelpCircle,
  Keyboard,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
} from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { Dropdown, useToast } from "@/components/ui";
import { useAuth } from "@/features/auth";
import {
  SIGN_IN_CONTEXT_STORAGE_KEY,
  type SignInContextMeta,
} from "@/features/auth/LoginForm";
import { listHostedZones, type HostedZone } from "@/features/hosted-zones";
import { useTheme } from "@/features/theme";
import { CONSOLE_NAV_ITEMS } from "./nav-config";

type ZoneSearchStatus = "idle" | "loading" | "success" | "error";

export interface ConsoleHeaderProps {
  onOpenMobileMenu: () => void;
  onToggleHelpPanel?: () => void;
  onOpenShortcuts?: () => void;
}

function AwsLogoMark() {
  return (
    <svg
      width="32"
      height="20"
      viewBox="0 0 64 38"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <text
        x="2"
        y="22"
        fill="#FFFFFF"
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
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M48.5 25.5L54.2 27.4L51.4 32.4"
        stroke="#FF9900"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ConsoleHeader({
  onOpenMobileMenu,
  onToggleHelpPanel,
  onOpenShortcuts,
}: ConsoleHeaderProps) {
  const { user, logout, refreshSession } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const toast = useToast();
  const router = useRouter();

  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isServicesOpen, setIsServicesOpen] = useState(false);
  const [matchingZones, setMatchingZones] = useState<HostedZone[]>([]);
  const [zoneSearchStatus, setZoneSearchStatus] =
    useState<ZoneSearchStatus>("idle");
  const [zoneSearchError, setZoneSearchError] = useState<string | null>(null);
  const [searchRetryTick, setSearchRetryTick] = useState(0);
  const [signInMeta, setSignInMeta] = useState<SignInContextMeta | null>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const servicesRef = useRef<HTMLDivElement>(null);
  const searchSeqRef = useRef(0);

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
        servicesRef.current &&
        !servicesRef.current.contains(event.target as Node)
      ) {
        setIsServicesOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredNavItems = searchQuery.trim()
    ? CONSOLE_NAV_ITEMS.filter(
        (item) =>
          item.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
          item.description.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : CONSOLE_NAV_ITEMS;

  const handleLogout = async () => {
    try {
      await logout();
      toast.info("Signed out", "Your console session has been closed.");
    } catch {
      toast.info("Signed out", "Your local session has been cleared.");
    } finally {
      router.replace("/login");
    }
  };

  return (
    <header className="sticky top-0 z-30 flex h-11 items-center justify-between border-b border-[#2a3644] bg-[#0f141a] px-2.5 text-white sm:px-4">
      {/* Left: Mobile toggle, AWS Logo, Services switcher, Global Search */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2.5">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="rounded-[6px] p-1.5 text-[#d1d5db] hover:bg-[#1f2933] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#539fe5] md:hidden"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </button>

        <Link
          href="/"
          aria-label="AWS Route 53 Home"
          className="flex items-center gap-2 rounded-[6px] px-1.5 py-1 hover:bg-[#1f2933] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#539fe5]"
        >
          <AwsLogoMark />
        </Link>

        {/* Services Switcher */}
        <div ref={servicesRef} className="relative hidden sm:block">
          <button
            type="button"
            onClick={() => setIsServicesOpen((prev) => !prev)}
            aria-expanded={isServicesOpen}
            className={`inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2.5 text-[13px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#539fe5] ${
              isServicesOpen
                ? "bg-[#1f2933] text-white"
                : "text-[#f2f3f3] hover:bg-[#1f2933] hover:text-white"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5 text-[#d1d5db]" aria-hidden="true" />
            <span>Services</span>
          </button>

          {isServicesOpen ? (
            <div className="absolute top-full left-0 z-40 mt-1.5 w-76 rounded-[10px] border border-[#354150] bg-[#161d26] p-2 text-white shadow-xl">
              <p className="px-2.5 py-1.5 text-[11px] font-bold tracking-wider text-[#9ba7b6] uppercase">
                Networking &amp; Content Delivery
              </p>
              <div className="space-y-0.5">
                {CONSOLE_NAV_ITEMS.map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => setIsServicesOpen(false)}
                    className="block rounded-[6px] px-2.5 py-2 hover:bg-[#232f3e]"
                  >
                    <p className="text-[13px] font-bold text-white">
                      Route 53 &mdash; {item.label}
                    </p>
                    <p className="text-[11px] text-[#9ba7b6]">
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
          className="relative ml-1 hidden max-w-[420px] flex-1 md:block"
        >
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#9ba7b6]"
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
              placeholder="Search hosted zones or Route 53 features..."
              aria-label="Global console search"
              className="h-[30px] w-full rounded-[8px] border border-[#5f6b7a] bg-[#0f141a] pr-3 pl-8 text-[13px] text-white placeholder:italic placeholder:text-[#9ba7b6] focus:border-[#539fe5] focus:bg-[#161d26] focus:outline-none lg:pr-14"
            />
            <span className="pointer-events-none absolute right-2 hidden rounded-[4px] border border-[#414d5c] px-1.5 py-0.5 text-[10px] font-medium text-[#9ba7b6] lg:inline-block">
              [Alt+S]
            </span>
          </div>

          {isSearchOpen ? (
            <div className="absolute top-full right-0 left-0 z-40 mt-1.5 rounded-[10px] border border-[#354150] bg-[#161d26] py-1.5 text-white shadow-xl">
              {searchQuery.trim() ? (
                <div className="border-b border-[#354150] pb-1.5">
                  <p className="px-3 py-1 text-[11px] font-bold tracking-wider text-[#9ba7b6] uppercase">
                    Hosted Zones
                  </p>
                  {zoneSearchStatus === "loading" ? (
                    <p className="px-3 py-1.5 text-[12px] text-[#9ba7b6]">
                      Searching hosted zones...
                    </p>
                  ) : zoneSearchStatus === "error" ? (
                    <div
                      role="alert"
                      className="flex items-center justify-between gap-2 px-3 py-1.5 text-[12px]"
                    >
                      <span className="text-[#ff9b8c]">
                        {zoneSearchError ??
                          "Unable to search hosted zones. Please try again."}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSearchRetryTick((prev) => prev + 1)}
                        className="shrink-0 rounded border border-[#5f6b7a] px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#232f3e] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#539fe5]"
                      >
                        Retry
                      </button>
                    </div>
                  ) : zoneSearchStatus === "success" &&
                    matchingZones.length === 0 ? (
                    <p className="px-3 py-1.5 text-[12px] text-[#9ba7b6]">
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
                        className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[13px] hover:bg-[#232f3e]"
                      >
                        <span className="truncate font-semibold text-white">
                          {zone.name}
                        </span>
                        <span className="shrink-0 pl-3 font-mono text-[11px] text-[#9ba7b6]">
                          {zone.zone_type} · {zone.record_count} rec
                        </span>
                      </button>
                    ))
                  )}
                </div>
              ) : null}

              <p className="px-3 py-1 text-[11px] font-bold tracking-wider text-[#9ba7b6] uppercase">
                Route 53 Console Navigation
              </p>
              {filteredNavItems.length === 0 ? (
                <p className="px-3 py-2 text-[12px] text-[#9ba7b6]">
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
                    className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[13px] hover:bg-[#232f3e]"
                  >
                    <span className="font-semibold text-white">
                      {item.label}
                    </span>
                    <span className="truncate pl-3 text-[11px] text-[#9ba7b6]">
                      {item.description}
                    </span>
                  </button>
                ))
              )}
            </div>
          ) : null}
        </div>
      </div>

      {/* Right: Utility icons, Global Region indicator, Account Menu */}
      <div className="flex items-center">
        <div className="flex items-center gap-0.5 pr-1.5 sm:pr-2">
          <button
            type="button"
            title={
              theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
            }
            aria-label={
              theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
            }
            aria-pressed={theme === "dark"}
            onClick={toggleTheme}
            className="rounded-[4px] p-1.5 text-[#d1d5db] hover:bg-[#1f2933] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#539fe5]"
          >
            {theme === "dark" ? (
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
            onClick={() => onOpenShortcuts?.()}
            className="hidden rounded-[4px] p-1.5 text-[#d1d5db] hover:bg-[#1f2933] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#539fe5] sm:inline-flex"
          >
            <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Help & Documentation"
            aria-label="Toggle help panel"
            onClick={() => onToggleHelpPanel?.()}
            className="hidden rounded-[4px] p-1.5 text-[#d1d5db] hover:bg-[#1f2933] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#539fe5] lg:inline-flex"
          >
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <span
          className="hidden items-center border-l border-[#354150] px-3 text-[13px] font-bold text-[#f2f3f3] sm:inline-flex"
          title="Route 53 is a global service and does not require region selection"
        >
          <span>Global</span>
        </span>

        {user ? (
          <div className="border-l border-[#354150] pl-2">
            <Dropdown
              triggerAriaLabel="Account menu"
              triggerClassName="h-8 px-2.5 text-[13px] text-[#f2f3f3] hover:bg-[#1f2933] hover:text-white rounded-[6px]"
              triggerLabel={
                <span className="max-w-44 truncate font-bold">
                  {user.full_name}
                </span>
              }
              header={
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[11px] font-bold tracking-wider text-[#545b64] uppercase">
                    {signInMeta?.userType === "iam"
                      ? signInMeta.accountAlias
                        ? `IAM user · ${signInMeta.accountAlias}`
                        : "IAM user"
                      : "Root user · Local Account"}
                  </p>
                  <p className="truncate text-[13px] font-bold text-[#16191f]">
                    {user.full_name}
                  </p>
                  <p className="truncate text-[12px] text-[#414d5c]">
                    {user.email}
                  </p>
                </div>
              }
              items={[
                {
                  id: "sign-out",
                  label: "Sign out",
                  icon: <LogOut className="h-3.5 w-3.5" />,
                  danger: true,
                  onSelect: () => {
                    void handleLogout();
                  },
                },
              ]}
            />
          </div>
        ) : null}
      </div>
    </header>
  );
}
