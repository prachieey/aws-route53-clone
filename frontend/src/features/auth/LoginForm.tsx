"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Eye, EyeOff, Lock } from "lucide-react";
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
  const [userType, setUserType] = useState<UserSignInType>("root");
  const [fullName, setFullName] = useState("");
  const [accountAlias, setAccountAlias] = useState("");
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
    <div className="awsui-container w-full px-6 py-6">
      <div className="mb-4">
        <h1 className="text-[22px] leading-7 font-bold tracking-[-0.015em] text-[#16191f]">
          {mode === "register" ? "Create account" : "Sign in"}
        </h1>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {/* AWS Root user / IAM user selector */}
        {mode === "signin" ? (
          <fieldset className="space-y-2.5">
          <legend className="sr-only">Sign-in user type</legend>
          <label
            className={`flex cursor-pointer items-start gap-2.5 rounded-[10px] border px-3.5 py-3 transition-colors ${
              userType === "root"
                ? "border-[#0972d3] bg-[#f2f8fd]"
                : "border-[#d5dbdb] bg-white hover:bg-[#fafafa]"
            }`}
          >
            <input
              type="radio"
              name="aws-user-type"
              value="root"
              checked={userType === "root"}
              onChange={() => setUserType("root")}
              className="mt-0.5 h-4 w-4 accent-[#0972d3]"
            />
            <span className="block min-w-0">
              <span className="block text-[13px] leading-4 font-bold text-[#16191f]">
                Root user
              </span>
              <span className="mt-0.5 block text-[12px] leading-4 text-[#545b64]">
                Account owner that performs tasks requiring unrestricted access.
              </span>
            </span>
          </label>

          <label
            className={`flex cursor-pointer items-start gap-2.5 rounded-[10px] border px-3.5 py-3 transition-colors ${
              userType === "iam"
                ? "border-[#0972d3] bg-[#f2f8fd]"
                : "border-[#d5dbdb] bg-white hover:bg-[#fafafa]"
            }`}
          >
            <input
              type="radio"
              name="aws-user-type"
              value="iam"
              checked={userType === "iam"}
              onChange={() => setUserType("iam")}
              className="mt-0.5 h-4 w-4 accent-[#0972d3]"
            />
            <span className="block min-w-0">
              <span className="block text-[13px] leading-4 font-bold text-[#16191f]">
                IAM user
              </span>
              <span className="mt-0.5 block text-[12px] leading-4 text-[#545b64]">
                User within an account that performs daily tasks.
              </span>
            </span>
          </label>
        </fieldset>
        ) : null}

        {sessionExpiredMessage ? (
          <div
            role="status"
            className="flex items-start gap-2 rounded-[8px] border border-[#8d6605] bg-[#fffaf0] p-3 text-[12px] leading-4 text-[#16191f]"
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
            className="flex items-start gap-2 rounded-[8px] border border-[#d13212] bg-[#fdf3f1] p-3 text-[12px] leading-4 text-[#16191f]"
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
          <Input
            label="Account ID (12 digits) or account alias"
            name="account_alias"
            type="text"
            placeholder="e.g., 123456789012 or route53-local"
            helperText="Optional mock IAM account context shown in your console account menu."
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
        ) : null}

        <Input
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          placeholder={
            mode === "register"
              ? "you@example.com"
              : userType === "root"
                ? "admin@route53.local"
                : "iam-user@route53.local"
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

        <div className="relative">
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
            className="pr-9"
            onChange={(event) => {
              setPassword(event.target.value);
              if (fieldErrors.password) {
                setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }
            }}
          />
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute top-[28px] right-2.5 rounded-[6px] p-1 text-[#545b64] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3] disabled:opacity-50"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="pt-1">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={isSubmitting}
            className="w-full"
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

        <div className="text-center">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => {
              setMode((prev) => (prev === "signin" ? "register" : "signin"));
              setFieldErrors({});
              setFormError(null);
            }}
            className="text-[13px] font-semibold text-[#0972d3] hover:text-[#033160] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
          >
            {mode === "signin"
              ? "Create a new account"
              : "Already have an account? Sign in"}
          </button>
        </div>

        <div className="flex items-start gap-2 border-t border-[#eaeded] pt-3.5 text-[12px] leading-4 text-[#545b64]">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Mock authentication secured via HttpOnly session cookies.
          </span>
        </div>
      </form>
    </div>
  );
}
