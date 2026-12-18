"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertCircle, Info } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { Button, Input } from "@/components/ui";
import { useAuth } from "./AuthProvider";

const MAX_EMAIL_LENGTH = 254;
const MAX_EMAIL_LOCAL_LENGTH = 64;
const EMAIL_REGEX =
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

function isValidEmailAddress(email: string): boolean {
  if (!email || email.length > MAX_EMAIL_LENGTH || !EMAIL_REGEX.test(email)) {
    return false;
  }
  const atIndex = email.indexOf("@");
  return atIndex > 0 && atIndex <= MAX_EMAIL_LOCAL_LENGTH;
}
const ACCOUNT_ALIAS_REGEX = /^(\d{12}|[a-z0-9][a-z0-9-]{1,62})$/i;

export const SIGN_IN_CONTEXT_STORAGE_KEY = "route53_signin_context";

export type UserSignInType = "root" | "iam";

export interface SignInContextMeta {
  userType: UserSignInType;
  accountAlias?: string;
}

export interface LoginFormProps {
  onSuccess?: () => void;
}

interface FieldErrors {
  fullName?: string;
  accountAlias?: string;
  email?: string;
  password?: string;
}

export function LoginForm({ onSuccess }: LoginFormProps) {
  const { login, register, sessionExpiredMessage, clearSessionExpiredMessage } =
    useAuth();

  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [userType, setUserType] = useState<UserSignInType>("iam");
  const [fullName, setFullName] = useState("");
  const [accountAlias, setAccountAlias] = useState("");
  const [rememberAccount, setRememberAccount] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validate = (): FieldErrors => {
    const errors: FieldErrors = {};
    const trimmedEmail = email.trim();
    const trimmedAlias = accountAlias.trim();

    if (mode === "register") {
      if (fullName.trim().length < 2) {
        errors.fullName = "Full name must be at least 2 characters.";
      }
    } else if (
      userType === "iam" &&
      trimmedAlias &&
      !ACCOUNT_ALIAS_REGEX.test(trimmedAlias)
    ) {
      errors.accountAlias =
        "Enter a 12-digit AWS account ID or valid account alias (letters, digits, hyphens).";
    }

    if (!trimmedEmail) {
      errors.email = "Email address is required.";
    } else if (!isValidEmailAddress(trimmedEmail)) {
      errors.email = "Enter a valid email address.";
    }

    if (!password) {
      errors.password = "Password is required.";
    } else if (mode === "register" && password.length < 8) {
      errors.password = "Password must be at least 8 characters.";
    }

    return errors;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    clearSessionExpiredMessage();

    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === "register") {
        await register({
          email: email.trim(),
          full_name: fullName.trim(),
          password,
        });
      } else {
        await login({
          email: email.trim(),
          password,
        });
      }
      try {
        const meta: SignInContextMeta = {
          userType: mode === "register" ? "root" : userType,
          accountAlias:
            mode === "signin" && userType === "iam" && accountAlias.trim()
              ? accountAlias.trim()
              : undefined,
        };
        window.sessionStorage.setItem(
          SIGN_IN_CONTEXT_STORAGE_KEY,
          JSON.stringify(meta)
        );
      } catch {
        // Ignore storage errors in restricted environments
      }
      onSuccess?.();
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError(
          "Unable to reach the authentication service. Check that the backend API is running and try again."
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full">
      <div className="rounded-[12px] border border-[#d5dbdb] bg-white px-6 py-5">
        <div className="mb-4 flex items-center gap-1.5">
          <h1 className="text-[19px] leading-6 font-bold text-[#16191f]">
            {mode === "register"
              ? "Create account"
              : userType === "iam"
                ? "IAM user sign in"
                : "Root user sign in"}
          </h1>
          <Info
            className="h-4 w-4 shrink-0 text-[#0972d3]"
            aria-hidden="true"
          />
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          {sessionExpiredMessage ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-[6px] border border-[#8d6605] bg-[#fffaf0] p-2.5 text-[12px] leading-4 text-[#16191f]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#8d6605]"
                aria-hidden="true"
              />
              <span>{sessionExpiredMessage}</span>
            </div>
          ) : null}

          {formError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[6px] border border-[#d13212] bg-[#fdf3f1] p-2.5 text-[12px] leading-4 text-[#16191f]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#d13212]"
                aria-hidden="true"
              />
              <span>{formError}</span>
            </div>
          ) : null}

          {mode === "register" ? (
            <Input
              label="Full name"
              name="full_name"
              type="text"
              autoComplete="name"
              required
              placeholder="Alex Rivera"
              value={fullName}
              disabled={isSubmitting}
              error={fieldErrors.fullName}
              onChange={(event) => {
                setFullName(event.target.value);
                if (fieldErrors.fullName) {
                  setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                }
              }}
            />
          ) : userType === "iam" ? (
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between">
                <label
                  htmlFor="login-account-alias"
                  className="text-[12px] font-semibold text-[#16191f]"
                >
                  Account ID or alias{" "}
                  <span className="font-normal text-[#0972d3]">
                    (Don&apos;t have?)
                  </span>
                </label>
              </div>
              <Input
                id="login-account-alias"
                name="account_alias"
                type="text"
                aria-label="Account ID (12 digits) or account alias"
                placeholder="123456789012"
                value={accountAlias}
                disabled={isSubmitting}
                error={fieldErrors.accountAlias}
                onChange={(event) => {
                  setAccountAlias(event.target.value);
                  if (fieldErrors.accountAlias) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      accountAlias: undefined,
                    }));
                  }
                }}
              />
              <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] text-[#414d5c]">
                <input
                  type="checkbox"
                  checked={rememberAccount}
                  onChange={(event) => setRememberAccount(event.target.checked)}
                  className="h-3.5 w-3.5 rounded border-[#879596] accent-[#0972d3]"
                />
                <span>Remember this account</span>
              </label>
            </div>
          ) : null}

          <Input
            label={
              mode === "register"
                ? "Email address"
                : userType === "iam"
                  ? "IAM username"
                  : "Root user email address"
            }
            aria-label="Email address"
            name="email"
            type="email"
            autoComplete="email"
            placeholder={
              mode === "register"
                ? "you@example.com"
                : "admin@route53.local"
            }
            value={email}
            disabled={isSubmitting}
            error={fieldErrors.email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (fieldErrors.email) {
                setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }
            }}
          />

          <div className="space-y-1.5">
            <Input
              label="Password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete={
                mode === "register" ? "new-password" : "current-password"
              }
              placeholder="Enter your password"
              value={password}
              disabled={isSubmitting}
              error={fieldErrors.password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
            />

            <div className="flex items-center justify-between text-[12px]">
              <label className="inline-flex cursor-pointer items-center gap-2 text-[#414d5c]">
                <input
                  type="checkbox"
                  checked={showPassword}
                  disabled={isSubmitting}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onChange={(event) => setShowPassword(event.target.checked)}
                  className="h-3.5 w-3.5 rounded border-[#879596] accent-[#0972d3]"
                />
                <span>Show Password</span>
              </label>
              {mode === "signin" ? (
                <button
                  type="button"
                  onClick={() =>
                    setFormError(
                      "Use your registered email and password, or create a new local account below."
                    )
                  }
                  className="text-[12px] font-medium text-[#0972d3] hover:text-[#033160] hover:underline"
                >
                  Having trouble?
                </button>
              ) : null}
            </div>
          </div>

          {/* Primary AWS Orange Pill Sign-In Button */}
          <div className="pt-1">
            <Button
              type="submit"
              variant="aws-orange"
              size="lg"
              loading={isSubmitting}
              className="w-full rounded-full font-bold"
            >
              {isSubmitting
                ? mode === "register"
                  ? "Creating account..."
                  : "Signing in..."
                : mode === "register"
                  ? "Create account"
                  : "Sign in"}
            </Button>
          </div>

          {mode === "signin" ? (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setUserType((prev) => (prev === "iam" ? "root" : "iam"));
                setFieldErrors({});
              }}
              className="flex h-[34px] w-full items-center justify-center rounded-full border border-[#0972d3] bg-white px-4 text-[12.5px] font-bold text-[#0972d3] transition-colors hover:bg-[#f2f8fd] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
            >
              {userType === "iam"
                ? "Sign in using root user email"
                : "Sign in using IAM user"}
            </button>
          ) : null}

          <div className="pt-0.5 text-center">
            {mode === "signin" ? (
              <Link
                href="/signup"
                className="text-[12.5px] font-bold text-[#0972d3] hover:text-[#033160] hover:underline"
              >
                Create a new AWS account
              </Link>
            ) : (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setMode("signin");
                  setFieldErrors({});
                  setFormError(null);
                }}
                className="text-[12.5px] font-bold text-[#0972d3] hover:text-[#033160] hover:underline"
              >
                Already have an account? Sign in
              </button>
            )}
          </div>

          {/* Local Demo Info Box matching reference screenshot */}
          <div className="rounded-[6px] border border-[#eaeded] bg-[#fafafa] p-3 text-[11.5px] leading-4 text-[#414d5c]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#16191f]">
                Local session (Evaluator)
              </span>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setMode((prev) => (prev === "signin" ? "register" : "signin"));
                  setFieldErrors({});
                  setFormError(null);
                }}
                className="rounded-full border border-[#0972d3] bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#0972d3] hover:bg-[#f2f8fd]"
              >
                {mode === "signin" ? "Create a new account" : "Back to sign in"}
              </button>
            </div>
            <p className="mt-1 text-[#545b64]">
              Sign in with your seeded local credentials or register a fresh
              account. Sessions persist via HttpOnly cookies.
            </p>
          </div>
        </form>
      </div>

      <p className="mt-3 px-1 text-[11px] leading-4 text-[#545b64]">
        By continuing, you agree to{" "}
        <span className="text-[#0972d3] underline">AWS Customer Agreement</span>{" "}
        or other agreement for AWS services, and the{" "}
        <span className="text-[#0972d3] underline">Privacy Notice</span>. This
        site uses essential cookies.
      </p>
    </div>
  );
}
