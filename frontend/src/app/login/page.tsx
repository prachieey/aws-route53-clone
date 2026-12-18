"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  ChevronDown,
  Info,
  Moon,
  Sun,
  X,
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
      width="68"
      height="40"
      viewBox="0 0 64 38"
      fill="none"
      aria-label="AWS"
      className="text-[#16191f] dark:text-white"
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

function LightsailRobotIllustration() {
  return (
    <svg
      width="116"
      height="116"
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
      className="text-white/90"
    >
      <line x1="60" y1="16" x2="60" y2="28" stroke="currentColor" strokeWidth="2" />
      <circle cx="60" cy="14" r="3" stroke="currentColor" strokeWidth="2" />
      <rect x="40" y="28" width="40" height="26" rx="12" stroke="currentColor" strokeWidth="2" />
      <circle cx="52" cy="41" r="3" fill="currentColor" />
      <circle cx="68" cy="41" r="3" fill="currentColor" />
      <rect x="44" y="58" width="32" height="30" rx="4" stroke="currentColor" strokeWidth="2" />
      <circle cx="60" cy="73" r="6" stroke="currentColor" strokeWidth="2" />
      <path d="M44 66L30 78L36 82L44 74" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M76 66L90 54" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="92" cy="50" r="4" stroke="currentColor" strokeWidth="2" />
      <line x1="52" y1="88" x2="52" y2="108" stroke="currentColor" strokeWidth="2" />
      <line x1="68" y1="88" x2="68" y2="108" stroke="currentColor" strokeWidth="2" />
      <line x1="20" y1="108" x2="100" y2="108" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.6" />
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
      router.replace(safeNext === "/" ? "/hosted-zones" : safeNext);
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

  return (
    <LoginForm
      onSuccess={() =>
        router.replace(safeNext === "/" ? "/hosted-zones" : safeNext)
      }
    />
  );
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
  const [showUpdateBanner, setShowUpdateBanner] = useState(true);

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
      <header className="flex w-full flex-wrap items-center justify-end gap-x-4 gap-y-1 px-4 py-2.5 text-[12px] sm:px-6">
        <span className="font-semibold text-[#0972d3]">Provide feedback</span>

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
            className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[4px] px-1.5 font-semibold text-[#0972d3] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
          >
            <span>
              {isMultiSessionUnavailable
                ? "Multi-session unavailable"
                : multiSession
                  ? "Multi-session enabled"
                  : "Multi-session disabled"}
            </span>
            <ChevronDown className="h-3 w-3 shrink-0" aria-hidden="true" />
          </button>

          {isMultiSessionOpen ? (
            <div
              role="dialog"
              aria-label="Multi-session settings"
              className="absolute top-full right-0 z-40 mt-1.5 w-80 max-w-[calc(100vw-2rem)] rounded-[8px] border border-[#d5dbdb] bg-white p-4 text-left shadow-[0_4px_20px_1px_rgba(0,7,22,0.14)]"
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
                <p className="mt-2 rounded-[4px] border border-[#eaeded] bg-[#fafafa] px-2.5 py-1.5 font-mono text-[11px] text-[#414d5c]">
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
            className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[4px] px-1.5 font-semibold text-[#0972d3] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
          >
            <span>{currentLanguage.label}</span>
            <ChevronDown className="h-3 w-3 shrink-0" aria-hidden="true" />
          </button>

          {isLangOpen ? (
            <div
              role="listbox"
              aria-label="Available languages"
              className="absolute top-full right-0 z-40 mt-1.5 w-56 rounded-[8px] border border-[#d5dbdb] bg-white py-1.5 shadow-[0_4px_20px_1px_rgba(0,7,22,0.14)]"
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

        {/* Subtle theme toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={
            theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
          }
          aria-pressed={theme === "dark"}
          className="inline-flex h-7 items-center gap-1 rounded-[4px] px-1.5 text-[#545b64] hover:bg-[#f2f3f3] hover:text-[#16191f]"
        >
          {theme === "dark" ? (
            <Sun className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Moon className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-[900px] flex-1 flex-col px-4 pt-2 pb-10 sm:px-6">
        {/* Centered AWS Logo */}
        <div className="mb-4 flex justify-center">
          <AwsSignInLogo />
        </div>

        {/* AWS Sign-In Update Info Banner */}
        {showUpdateBanner ? (
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-[8px] border border-[#0972d3] bg-[#f2f8fd] px-4 py-3 text-[12px] leading-4 text-[#16191f]">
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-[#0972d3]"
                aria-hidden="true"
              />
              <div>
                <p className="font-bold text-[#16191f]">
                  AWS sign-in is getting an update
                </p>
                <p className="mt-0.5 text-[#414d5c]">
                  Starting in mid-2026,{" "}
                  <span className="text-[#0972d3] underline">
                    Amazon Web Services (AWS)
                  </span>{" "}
                  is introducing updates to the AWS sign-in and sign-up pages.
                  These updates include new options for how you create and
                  access your account.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setShowUpdateBanner(false)}
                className="rounded-full border border-[#545b64] bg-white px-3 py-1 text-[11.5px] font-semibold text-[#16191f] hover:bg-[#fafafa]"
              >
                Change to new experience
              </button>
              <button
                type="button"
                aria-label="Dismiss update banner"
                onClick={() => setShowUpdateBanner(false)}
                className="rounded p-0.5 text-[#545b64] hover:text-[#16191f]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {/* 2-Column Layout: Sign-In Form + Amazon Lightsail Promo Banner */}
        <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-12">
          <div className="mx-auto w-full max-w-[380px] lg:col-span-5 lg:max-w-none">
            <Suspense fallback={<LoadingState message="Loading sign in..." />}>
              <LoginPageContent />
            </Suspense>
          </div>

          {/* Right Side: Amazon Lightsail Promo Card matching reference screenshot */}
          <aside
            aria-label="Amazon Lightsail announcement"
            className="relative hidden min-h-[380px] overflow-hidden rounded-[4px] bg-[#000000] text-white lg:col-span-7 lg:flex lg:flex-col lg:justify-between"
            style={{
              background:
                "radial-gradient(circle at 72% 28%, #f5a623 0%, #c96408 32%, #4a1e04 62%, #000000 84%)",
            }}
          >
            <div className="px-10 pt-10">
              <h2 className="text-[26px] leading-8 font-bold tracking-[-0.01em] text-white">
                Amazon Lightsail
              </h2>
              <p className="mt-2 max-w-[280px] text-[14px] leading-5 text-white/90">
                Lightsail is the easiest way to get started on AWS
              </p>
              <div className="mt-4">
                <span className="inline-block border border-white/75 px-4 py-1.5 text-[12px] font-bold text-white">
                  Learn more &raquo;
                </span>
              </div>
            </div>

            <div className="flex justify-end px-8 pb-4">
              <LightsailRobotIllustration />
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
