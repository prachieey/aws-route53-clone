"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ChevronDown, Globe, Gift } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { Input } from "@/components/ui";
import { useAuth } from "@/features/auth";

function AwsSmallLogo() {
  return (
    <svg
      width="42"
      height="26"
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

export default function SignupPage() {
  const router = useRouter();
  const { register } = useAuth();

  const [step, setStep] = useState<"email" | "details">("email");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleContinueEmail = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes("@")) {
      setErrorMessage("Enter a valid email address.");
      return;
    }
    setStep("details");
  };

  const handleRegister = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    if (fullName.trim().length < 2) {
      setErrorMessage("Full name must be at least 2 characters.");
      return;
    }
    if (password.length < 8) {
      setErrorMessage("Password must be at least 8 characters.");
      return;
    }

    setIsSubmitting(true);
    try {
      await register({
        email: email.trim(),
        full_name: fullName.trim(),
        password,
      });
      router.replace("/hosted-zones");
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to create account. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#16191f]">
      {/* Top Bar */}
      <header className="flex items-center justify-between px-6 py-3">
        <Link href="/login" aria-label="AWS Home">
          <AwsSmallLogo />
        </Link>
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-[#d5dbdb] bg-white px-2.5 text-[12px] font-semibold text-[#16191f]">
            <Globe className="h-3.5 w-3.5 text-[#414d5c]" aria-hidden="true" />
            <span>English</span>
            <ChevronDown className="h-3 w-3 text-[#545b64]" aria-hidden="true" />
          </span>
          <Link
            href="/login"
            className="inline-flex h-8 items-center rounded-[4px] border border-[#d5dbdb] bg-white px-3 text-[12px] font-semibold text-[#16191f] hover:bg-[#fafafa]"
          >
            Sign in
          </Link>
        </div>
      </header>

      {/* Main Sign Up Card */}
      <main className="mx-auto flex w-full max-w-[460px] flex-1 flex-col justify-center px-4 py-6">
        <div className="rounded-[8px] border border-[#eaeded] bg-white p-7 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
          <h1 className="text-[26px] leading-8 font-bold text-[#16191f]">
            Sign up for AWS
          </h1>
          <p className="mt-1.5 text-[12px] text-[#545b64]">
            Local demo. Use a fictional email and a unique test password.
          </p>

          {/* Credits Promo Box */}
          <div className="mt-4 flex items-start gap-3 rounded-[6px] border border-[#eaeded] bg-white p-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[4px] bg-[#ff6600] text-white">
              <Gift className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="text-[11.5px] leading-4">
              <p className="font-bold text-[#16191f]">
                Get up to USD $200 in credits for most new customers
              </p>
              <p className="mt-0.5 text-[#545b64]">
                Start with USD $100 in AWS credits, plus earn up to USD $100 by
                completing various activities. Try out select AWS services for
                free up to 6 months.
              </p>
            </div>
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-[6px] border border-[#d13212] bg-[#fdf3f1] p-2.5 text-[12px] text-[#16191f]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#d13212]"
                aria-hidden="true"
              />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          {step === "email" ? (
            <form onSubmit={handleContinueEmail} className="mt-5 space-y-3">
              <Input
                label="Email"
                name="email"
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <button
                type="submit"
                className="h-[34px] w-full rounded-[4px] border border-[#d5dbdb] bg-[#f2f3f3] text-[12.5px] font-bold text-[#16191f] transition-colors hover:bg-[#eaeded]"
              >
                Continue with email
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="mt-5 space-y-3">
              <div className="flex items-center justify-between rounded-[4px] bg-[#fafafa] px-3 py-1.5 text-[12px]">
                <span className="truncate font-semibold text-[#16191f]">
                  {email}
                </span>
                <button
                  type="button"
                  onClick={() => setStep("email")}
                  className="text-[#0972d3] hover:underline"
                >
                  Change
                </button>
              </div>
              <Input
                label="Full name"
                name="full_name"
                type="text"
                required
                placeholder="Alex Rivera"
                value={fullName}
                disabled={isSubmitting}
                onChange={(event) => setFullName(event.target.value)}
              />
              <Input
                label="Password"
                name="password"
                type="password"
                required
                placeholder="At least 8 characters"
                value={password}
                disabled={isSubmitting}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                type="submit"
                disabled={isSubmitting}
                className="h-[34px] w-full rounded-[4px] bg-[#16191f] text-[12.5px] font-bold text-white transition-colors hover:bg-[#2b313a] disabled:opacity-55"
              >
                {isSubmitting ? "Creating account..." : "Create AWS account"}
              </button>
            </form>
          )}

          <div className="my-4 flex items-center gap-3 text-[11px] text-[#687078]">
            <div className="h-px flex-1 bg-[#eaeded]" />
            <span>OR</span>
            <div className="h-px flex-1 bg-[#eaeded]" />
          </div>

          <div className="grid grid-cols-4 gap-2">
            {["Google", "GitHub", "Apple", "Amazon"].map((provider) => (
              <button
                key={provider}
                type="button"
                disabled
                title={`${provider} sign-up is disabled in this local clone`}
                className="flex h-[32px] items-center justify-center rounded-[4px] border border-[#d5dbdb] bg-white text-[11.5px] font-semibold text-[#414d5c] opacity-75"
              >
                {provider}
              </button>
            ))}
          </div>

          <p className="mt-4 text-[11px] leading-4 text-[#545b64]">
            By continuing and signing up to AWS, you agree to the{" "}
            <span className="text-[#0972d3] underline">
              AWS Customer Agreement
            </span>
            , and you acknowledge you have read the{" "}
            <span className="text-[#0972d3] underline">AWS Privacy Notice</span>
            . New users will create an{" "}
            <span className="text-[#0972d3] underline">AWS Builder ID</span> to
            access AWS accounts.
          </p>
        </div>

        {/* Advanced Features Card */}
        <div className="mt-4 rounded-[8px] border border-[#eaeded] bg-white p-6">
          <h2 className="text-[15px] font-bold text-[#16191f]">
            Sign up with advanced features
          </h2>
          <p className="mt-1.5 text-[12px] leading-4 text-[#545b64]">
            Continue with advanced features if you have regulated workloads,
            want complete control over where your content is stored, or require
            advanced features right away.
          </p>
        </div>
      </main>

      {/* Footer */}
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#eaeded] px-6 py-3 text-[11px] text-[#545b64]">
        <span className="underline">Submit Feedback</span>
        <span>
          &copy; 2026, Amazon Web Services, Inc. or its affiliates. | Privacy |
          Site Terms | Cookie Notice
        </span>
      </footer>
    </div>
  );
}
