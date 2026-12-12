"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronDown,
  ExternalLink,
  Globe,
  MessageSquare,
  Moon,
  ShieldOff,
  Sun,
} from "lucide-react";
import { LoadingState } from "@/components/ui";
import { getSafeRedirectPath, LoginForm, useAuth } from "@/features/auth";
import { useTheme } from "@/features/theme";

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
  const [language, setLanguage] = useState("English");
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#16191f]">
      {/* Top-right AWS Sign-In utility bar */}
      <header className="flex w-full items-center justify-end gap-5 px-6 py-3.5 text-[12px] text-[#16191f]">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={
            theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
          }
          aria-pressed={theme === "dark"}
          className="inline-flex items-center gap-1.5 rounded-[3px] px-2 py-1 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
        >
          {theme === "dark" ? (
            <>
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Light mode</span>
            </>
          ) : (
            <>
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dark mode</span>
            </>
          )}
        </button>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 text-[#0972d3] hover:text-[#033160] hover:underline"
        >
          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Provide feedback</span>
        </button>

        <span
          className="inline-flex items-center gap-1.5 text-[#545b64]"
          title="Multi-session support is disabled in this local console"
        >
          <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Multi-session disabled</span>
        </span>

        <div className="relative inline-flex items-center">
          <Globe
            className="pointer-events-none mr-1 h-3.5 w-3.5 text-[#545b64]"
            aria-hidden="true"
          />
          <select
            aria-label="Language"
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            className="appearance-none bg-transparent pr-4 text-[12px] font-medium text-[#16191f] focus:outline-none"
          >
            <option value="English">English</option>
          </select>
          <ChevronDown
            className="pointer-events-none -ml-3.5 h-3.5 w-3.5 text-[#545b64]"
            aria-hidden="true"
          />
        </div>
      </header>

      {/* Main Content: Upper-center AWS logo + 2-column Sign-in & AWS Ops Agent Banner */}
      <main className="mx-auto flex w-full max-w-[1040px] flex-1 flex-col justify-center px-6 pt-2 pb-10">
        {/* AWS Logo placed near upper center */}
        <div className="mb-8 flex justify-center">
          <AwsSignInLogo />
        </div>

        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          {/* Left Side: AWS Sign-In Card */}
          <div className="lg:col-span-5">
            <Suspense fallback={<LoadingState message="Loading sign in..." />}>
              <LoginPageContent />
            </Suspense>
          </div>

          {/* Right Side: AWS Ops Agent Promotional Banner */}
          <aside
            aria-label="AWS Ops Agent announcement"
            className="hidden overflow-hidden rounded-[2px] border border-[#d5dbdb] bg-[#000000] text-white lg:col-span-7 lg:flex lg:flex-col"
          >
            {/* Black content area */}
            <div className="flex flex-1 flex-col justify-center bg-[#000000] px-10 py-10">
              <h2 className="text-[28px] leading-[36px] font-bold tracking-[-0.02em] text-white">
                AWS Ops Agent (formerly AWS DevOps Agent)
              </h2>
              <p className="mt-3 text-[15px] leading-[22px] font-normal text-[#d5dbdb]">
                Your command center for agent-driven operations
              </p>
              <div className="mt-6">
                <a
                  href="#aws-ops-agent-blog"
                  onClick={(event) => event.preventDefault()}
                  className="inline-flex items-center gap-1.5 text-[14px] font-bold text-[#539fe5] hover:text-[#89c4ff] hover:underline"
                >
                  <span>Read the blog</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>

            {/* Colourful geometric patterned artwork strip */}
            <div className="h-[140px] w-full shrink-0 overflow-hidden">
              <AwsOpsAgentPatternStrip />
            </div>
          </aside>
        </div>
      </main>

      {/* AWS Sign-In Page Footer */}
      <footer className="mx-auto w-full max-w-[1040px] border-t border-[#eaeded] bg-white px-6 py-5 text-[12px] text-[#545b64]">
        <div className="flex flex-col items-center justify-between gap-2 sm:flex-row">
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="#privacy"
              onClick={(event) => event.preventDefault()}
              className="text-[#0972d3] hover:underline"
            >
              Privacy
            </a>
            <a
              href="#terms"
              onClick={(event) => event.preventDefault()}
              className="text-[#0972d3] hover:underline"
            >
              Terms
            </a>
            <a
              href="#cookie-preferences"
              onClick={(event) => event.preventDefault()}
              className="text-[#0972d3] hover:underline"
            >
              Cookie preferences
            </a>
          </div>
          <p className="text-[#545b64]">
            &copy; 2026, Amazon Web Services, Inc. or its affiliates. All rights
            reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
