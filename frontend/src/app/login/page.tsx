"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  ChevronDown,
  Globe,
  Moon,
  ShieldCheck,
  ShieldOff,
  Sun,
} from "lucide-react";
import { Badge, Button, LoadingState } from "@/components/ui";
import { getSafeRedirectPath, LoginForm, useAuth } from "@/features/auth";
import { useTheme } from "@/features/theme";
import {
  getMultiSessionUnavailableReason,
  getOrCreateTabSessionSlot,
  isMultiSessionEnabled,
  isMultiSessionSupported,
  MULTI_SESSION_STORAGE_KEY,
  setMultiSessionEnabled,
  type MultiSessionUnavailableReason,
} from "@/lib/session-mode";

const LANGUAGE_STORAGE_KEY = "route53_language";

interface SupportedLanguage {
  code: string;
  label: string;
}

const DEFAULT_LANGUAGE: SupportedLanguage = {
  code: "en-US",
  label: "English (US)",
};

const SUPPORTED_LANGUAGES: readonly SupportedLanguage[] = [
  DEFAULT_LANGUAGE,
] as const;

function AwsSignInLogo() {
  return (
    <svg
      width="78"
      height="46"
      viewBox="0 0 64 38"
      fill="none"
      aria-label="AWS"
      className="text-[#16191f]"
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

function AwsOpsAgentPatternStrip() {
  return (
    <svg
      viewBox="0 0 560 140"
      fill="none"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className="h-full w-full"
    >
      {/* Base grid background */}
      <rect width="560" height="140" fill="#0f1111" />

      {/* Row 1 (y: 0..70), 8 geometric 70x70 tiles */}
      {/* Tile 1: Deep purple + orange quarter circle */}
      <rect x="0" y="0" width="70" height="70" fill="#4c1d95" />
      <path d="M0 70 A70 70 0 0 1 70 0 L70 70 Z" fill="#ff9900" />

      {/* Tile 2: Cyan + dark navy diagonal triangle */}
      <rect x="70" y="0" width="70" height="70" fill="#06b6d4" />
      <polygon points="70,0 140,0 70,70" fill="#1e3a8a" />
      <circle cx="116" cy="46" r="14" fill="#facc15" />

      {/* Tile 3: Magenta + white/pink concentric half-circle */}
      <rect x="140" y="0" width="70" height="70" fill="#db2777" />
      <path d="M140 70 A35 35 0 0 1 210 70 Z" fill="#f472b6" />
      <rect x="155" y="14" width="40" height="14" rx="7" fill="#38bdf8" />

      {/* Tile 4: Electric blue + emerald geometric diamond */}
      <rect x="210" y="0" width="70" height="70" fill="#2563eb" />
      <polygon points="245,8 272,35 245,62 218,35" fill="#10b981" />
      <circle cx="245" cy="35" r="10" fill="#ffffff" />

      {/* Tile 5: Orange + indigo stripes */}
      <rect x="280" y="0" width="70" height="70" fill="#f97316" />
      <rect x="280" y="0" width="70" height="18" fill="#312e81" />
      <rect x="280" y="34" width="70" height="18" fill="#ec4899" />

      {/* Tile 6: Teal + purple quarter arc */}
      <rect x="350" y="0" width="70" height="70" fill="#0d9488" />
      <path d="M350 0 A70 70 0 0 0 420 70 L420 0 Z" fill="#7c3aed" />
      <circle cx="372" cy="48" r="12" fill="#facc15" />

      {/* Tile 7: Violet + cyan/orange split */}
      <rect x="420" y="0" width="70" height="70" fill="#6d28d9" />
      <polygon points="420,70 490,0 490,70" fill="#0ea5e9" />
      <circle cx="442" cy="24" r="13" fill="#ff9900" />

      {/* Tile 8: Coral + deep blue arc */}
      <rect x="490" y="0" width="70" height="70" fill="#e11d48" />
      <path d="M490 0 A70 70 0 0 1 560 70 L490 70 Z" fill="#1d4ed8" />

      {/* Row 2 (y: 70..140), 8 geometric 70x70 tiles */}
      {/* Tile 9: Emerald + yellow circle */}
      <rect x="0" y="70" width="70" height="70" fill="#059669" />
      <circle cx="35" cy="105" r="24" fill="#facc15" />
      <circle cx="35" cy="105" r="10" fill="#1e1b4b" />

      {/* Tile 10: Deep purple + magenta pill bars */}
      <rect x="70" y="70" width="70" height="70" fill="#3b0764" />
      <rect x="82" y="84" width="46" height="12" rx="6" fill="#ec4899" />
      <rect x="82" y="102" width="46" height="12" rx="6" fill="#06b6d4" />
      <rect x="82" y="120" width="32" height="10" rx="5" fill="#ff9900" />

      {/* Tile 11: Sky blue + dark triangle */}
      <rect x="140" y="70" width="70" height="70" fill="#0284c7" />
      <polygon points="140,70 210,140 140,140" fill="#ff9900" />
      <circle cx="188" cy="92" r="12" fill="#f43f5e" />

      {/* Tile 12: Amber + purple semicircle */}
      <rect x="210" y="70" width="70" height="70" fill="#f59e0b" />
      <path d="M210 70 A35 35 0 0 0 280 70 Z" fill="#6d28d9" />
      <rect x="225" y="114" width="40" height="14" rx="7" fill="#0f172a" />

      {/* Tile 13: Indigo + cyan diamond */}
      <rect x="280" y="70" width="70" height="70" fill="#1e1b4b" />
      <polygon points="315,78 342,105 315,132 288,105" fill="#22d3ee" />

      {/* Tile 14: Rose + orange quarter arc */}
      <rect x="350" y="70" width="70" height="70" fill="#be185d" />
      <path d="M420 70 A70 70 0 0 1 350 140 L350 70 Z" fill="#fb923c" />

      {/* Tile 15: Emerald + blue diagonal */}
      <rect x="420" y="70" width="70" height="70" fill="#10b981" />
      <polygon points="420,70 490,70 490,140" fill="#2563eb" />
      <circle cx="444" cy="116" r="12" fill="#fde047" />

      {/* Tile 16: Purple + cyan concentric circles */}
      <rect x="490" y="70" width="70" height="70" fill="#4f46e5" />
      <path d="M490 140 A70 70 0 0 1 560 70 L560 140 Z" fill="#06b6d4" />
      <circle cx="515" cy="95" r="11" fill="#ff9900" />
    </svg>
  );
}

function LoginPageContent() {
  const { status } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const safeNext = getSafeRedirectPath(searchParams.get("next"));

  useEffect(() => {
    if (status === "authenticated") {
      router.replace(safeNext);
    }
  }, [status, router, safeNext]);

  if (status === "loading" || status === "authenticated") {
    return (
      <LoadingState
        message={
          status === "authenticated"
            ? "Redirecting to console..."
            : "Checking active session..."
        }
      />
    );
  }

  return <LoginForm onSuccess={() => router.replace(safeNext)} />;
}

export default function LoginPage() {
  const { theme, toggleTheme } = useTheme();
  const [selectedLangCode, setSelectedLangCode] = useState<string>("en-US");
  const [isLangOpen, setIsLangOpen] = useState(false);
  const [multiSession, setMultiSession] = useState<boolean>(false);
  const [multiSessionUnavailableReason, setMultiSessionUnavailableReason] =
    useState<MultiSessionUnavailableReason>(null);
  const [tabSlot, setTabSlot] = useState<string>("");
  const [isMultiSessionOpen, setIsMultiSessionOpen] = useState(false);

  const langRef = useRef<HTMLDivElement>(null);
  const multiSessionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const savedLang = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
      const valid = SUPPORTED_LANGUAGES.find((l) => l.code === savedLang);
      const resolved = valid ? valid.code : "en-US";
      setSelectedLangCode(resolved);
      document.documentElement.lang = resolved;
    } catch {
      document.documentElement.lang = "en-US";
    }

    const enabled = isMultiSessionEnabled();
    setMultiSession(enabled);
    setMultiSessionUnavailableReason(getMultiSessionUnavailableReason());
    setTabSlot(enabled ? getOrCreateTabSessionSlot() : "");

    const onStorage = (event: StorageEvent) => {
      if (event.key === MULTI_SESSION_STORAGE_KEY) {
        const nextEnabled = isMultiSessionEnabled();
        setMultiSession(nextEnabled);
        setMultiSessionUnavailableReason(getMultiSessionUnavailableReason());
        setTabSlot(nextEnabled ? getOrCreateTabSessionSlot() : "");
      }
      if (event.key === LANGUAGE_STORAGE_KEY && event.newValue) {
        const match = SUPPORTED_LANGUAGES.find(
          (l) => l.code === event.newValue
        );
        if (match) {
          setSelectedLangCode(match.code);
          document.documentElement.lang = match.code;
        }
      }
    };

    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (langRef.current && !langRef.current.contains(event.target as Node)) {
        setIsLangOpen(false);
      }
      if (
        multiSessionRef.current &&
        !multiSessionRef.current.contains(event.target as Node)
      ) {
        setIsMultiSessionOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsLangOpen(false);
        setIsMultiSessionOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const currentLanguage =
    SUPPORTED_LANGUAGES.find((l) => l.code === selectedLangCode) ??
    DEFAULT_LANGUAGE;

  const handleSelectLanguage = (code: string) => {
    setSelectedLangCode(code);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
    } catch {
      // Ignore storage errors
    }
    document.documentElement.lang = code;
    setIsLangOpen(false);
  };

  const isMultiSessionUnavailable = multiSessionUnavailableReason !== null;

  const handleToggleMultiSession = (nextEnabled: boolean) => {
    const actualEnabled = setMultiSessionEnabled(nextEnabled);
    setMultiSession(actualEnabled);
    if (nextEnabled && !actualEnabled) {
      setMultiSessionUnavailableReason(
        getMultiSessionUnavailableReason() ??
          (isMultiSessionSupported() ? "storage" : "crypto")
      );
      setTabSlot("");
      return;
    }
    setMultiSessionUnavailableReason(getMultiSessionUnavailableReason());
    setTabSlot(actualEnabled ? getOrCreateTabSessionSlot() : "");
    setIsMultiSessionOpen(false);
  };

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#16191f]">
      {/* Top-right AWS Sign-In utility bar */}
      <header className="flex w-full flex-wrap items-center justify-end gap-x-3 gap-y-1.5 px-4 py-3 text-[12px] text-[#16191f] sm:gap-x-4 sm:px-6">
        {/* Theme toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={
            theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
          }
          aria-pressed={theme === "dark"}
          className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-[6px] px-2 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
        >
          {theme === "dark" ? (
            <>
              <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Light mode</span>
            </>
          ) : (
            <>
              <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Dark mode</span>
            </>
          )}
        </button>

        {/* Functional Multi-session control */}
        <div ref={multiSessionRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setIsMultiSessionOpen((prev) => !prev);
              setIsLangOpen(false);
            }}
            aria-expanded={isMultiSessionOpen}
            aria-haspopup="dialog"
            className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-[6px] px-2 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
          >
            {multiSession ? (
              <ShieldCheck
                className="h-3.5 w-3.5 shrink-0 text-[#037f0c]"
                aria-hidden="true"
              />
            ) : (
              <ShieldOff
                className="h-3.5 w-3.5 shrink-0 text-[#545b64]"
                aria-hidden="true"
              />
            )}
            <span>
              {isMultiSessionUnavailable
                ? "Multi-session unavailable"
                : multiSession
                  ? "Multi-session enabled"
                  : "Multi-session disabled"}
            </span>
            <ChevronDown
              className="h-3.5 w-3.5 shrink-0 text-[#545b64]"
              aria-hidden="true"
            />
          </button>

          {isMultiSessionOpen ? (
            <div
              role="dialog"
              aria-label="Multi-session settings"
              className="absolute top-full right-0 z-40 mt-1.5 w-80 max-w-[calc(100vw-2rem)] rounded-[10px] border border-[#d5dbdb] bg-white p-4 text-left shadow-[0_4px_20px_1px_rgba(0,7,22,0.14)]"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-bold text-[#16191f]">
                  Multi-session support
                </p>
                <Badge variant={multiSession ? "success" : "neutral"}>
                  {isMultiSessionUnavailable
                    ? "Unavailable"
                    : multiSession
                      ? "Enabled"
                      : "Disabled"}
                </Badge>
              </div>
              <p className="mt-1.5 text-[12px] leading-4 text-[#545b64]">
                {multiSessionUnavailableReason === "crypto"
                  ? "Multi-session is unavailable in this browser context because Web Crypto is not available. Single-session authentication remains active."
                  : multiSessionUnavailableReason === "storage"
                    ? "Multi-session is unavailable because browser storage could not save the preference. Single-session authentication remains active."
                    : multiSession
                      ? "Each browser tab maintains its own isolated HttpOnly session cookie so signing in or out in one tab does not replace other tabs."
                      : "All browser tabs share a single HttpOnly session cookie. Enable multi-session to sign in independently per tab."}
              </p>
              {multiSession && tabSlot ? (
                <p className="mt-2 rounded-[6px] border border-[#eaeded] bg-[#fafafa] px-2.5 py-1.5 font-mono text-[11px] text-[#414d5c]">
                  Active tab slot: {tabSlot}
                </p>
              ) : null}
              <div className="mt-3 flex justify-end">
                <Button
                  type="button"
                  variant={multiSession ? "secondary" : "primary"}
                  size="sm"
                  disabled={isMultiSessionUnavailable && !multiSession}
                  onClick={() => handleToggleMultiSession(!multiSession)}
                >
                  {multiSession
                    ? "Disable multi-session"
                    : "Enable multi-session"}
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Functional Language selector */}
        <div ref={langRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setIsLangOpen((prev) => !prev);
              setIsMultiSessionOpen(false);
            }}
            aria-label="Language selector"
            aria-haspopup="listbox"
            aria-expanded={isLangOpen}
            className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-[6px] px-2 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
          >
            <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{currentLanguage.label}</span>
            <ChevronDown
              className="h-3.5 w-3.5 shrink-0 text-[#545b64]"
              aria-hidden="true"
            />
          </button>

          {isLangOpen ? (
            <div
              role="listbox"
              aria-label="Available languages"
              className="absolute top-full right-0 z-40 mt-1.5 w-56 rounded-[10px] border border-[#d5dbdb] bg-white py-1.5 shadow-[0_4px_20px_1px_rgba(0,7,22,0.14)]"
            >
              {SUPPORTED_LANGUAGES.map((lang) => {
                const isSelected = lang.code === currentLanguage.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelectLanguage(lang.code)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-[13px] transition-colors ${
                      isSelected
                        ? "bg-[#f2f8fd] font-bold text-[#0972d3]"
                        : "text-[#16191f] hover:bg-[#f2f3f3]"
                    }`}
                  >
                    <span>{lang.label}</span>
                    {isSelected ? (
                      <Check
                        className="h-3.5 w-3.5 shrink-0 text-[#0972d3]"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })}
              <p className="mt-1 border-t border-[#eaeded] px-3 pt-1.5 pb-1 text-[11px] text-[#545b64]">
                Only English (US) is supported in this local clone.
              </p>
            </div>
          ) : null}
        </div>
      </header>

      {/* Main Content: Upper-center AWS logo + 2-column Sign-in & AWS Console Banner */}
      <main className="mx-auto flex w-full max-w-[1040px] flex-1 flex-col justify-center px-4 pt-1 pb-6 sm:px-6">
        {/* AWS Logo placed near upper center */}
        <div className="mb-5 flex justify-center">
          <AwsSignInLogo />
        </div>

        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left Side: AWS Sign-In Card */}
          <div className="mx-auto w-full max-w-[440px] lg:col-span-5 lg:max-w-none">
            <Suspense fallback={<LoadingState message="Loading sign in..." />}>
              <LoginPageContent />
            </Suspense>
          </div>

          {/* Right Side: AWS Ops Agent Promotional Banner */}
          <aside
            aria-label="AWS Ops Agent announcement"
            className="hidden overflow-hidden rounded-[16px] border border-[#d5dbdb] bg-[#000000] text-white shadow-[0_1px_8px_rgba(0,28,36,0.12)] lg:col-span-7 lg:flex lg:flex-col"
          >
            {/* Black content area */}
            <div className="flex flex-1 flex-col justify-center bg-[#000000] px-10 py-10">
              <h2 className="text-[28px] leading-[36px] font-bold tracking-[-0.02em] text-white">
                Amazon Route 53 Local Console
              </h2>
              <p className="mt-3 text-[15px] leading-[22px] font-normal text-[#d5dbdb]">
                Manage Hosted Zones and DNS Resource Record Sets with persistent
                SQLite storage and RFC-aligned validation.
              </p>
            </div>

            {/* Colourful geometric patterned artwork strip */}
            <div className="h-[140px] w-full shrink-0 overflow-hidden">
              <AwsOpsAgentPatternStrip />
            </div>
          </aside>
        </div>
      </main>

      {/* AWS Sign-In Page Footer */}
      <footer className="mx-auto w-full max-w-[1040px] border-t border-[#eaeded] bg-white px-6 py-3.5 text-[12px] text-[#545b64]">
        <div className="flex flex-col items-center justify-between gap-2 sm:flex-row">
          <p className="text-[#545b64]">
            Local Route 53 Clone &middot; Mock Authentication (SQLite HttpOnly
            Session)
          </p>
          <p className="text-[#545b64]">
            &copy; 2026 AWS Route 53 Clone Assignment
          </p>
        </div>
      </footer>
    </div>
  );
}
