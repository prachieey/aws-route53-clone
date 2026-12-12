"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Eye, EyeOff, Lock } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { Button, Input } from "@/components/ui";
import { useAuth } from "./AuthProvider";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type UserSignInType = "root" | "iam";

export interface LoginFormProps {
  onSuccess?: () => void;
}

interface FieldErrors {
  email?: string;
  password?: string;
}

export function LoginForm({ onSuccess }: LoginFormProps) {
  const { login, sessionExpiredMessage, clearSessionExpiredMessage } =
    useAuth();

  const [userType, setUserType] = useState<UserSignInType>("root");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validate = (): FieldErrors => {
    const errors: FieldErrors = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      errors.email = "Email address is required.";
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = "Enter a valid email address.";
    }

    if (!password) {
      errors.password = "Password is required.";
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
      await login({
        email: email.trim(),
        password,
      });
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
    <div className="w-full rounded-[4px] border border-[#d5dbdb] bg-white px-6 py-6 shadow-[0_1px_1px_rgba(0,28,36,0.08)]">
      <div className="mb-4">
        <h1 className="text-[22px] leading-7 font-bold tracking-[-0.01em] text-[#16191f]">
          Sign in
        </h1>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {/* AWS Root user / IAM user selector */}
        <fieldset className="space-y-2">
          <legend className="sr-only">Sign-in user type</legend>
          <label
            className={`flex cursor-pointer items-start gap-2.5 rounded-[3px] border px-3 py-2.5 transition-colors ${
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
            <div className="min-w-0">
              <p className="text-[13px] leading-4 font-bold text-[#16191f]">
                Root user
              </p>
              <p className="mt-0.5 text-[12px] leading-4 text-[#545b64]">
                Account owner that performs tasks requiring unrestricted access.
              </p>
            </div>
          </label>

          <label
            className={`flex cursor-pointer items-start gap-2.5 rounded-[3px] border px-3 py-2.5 transition-colors ${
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
            <div className="min-w-0">
              <p className="text-[13px] leading-4 font-bold text-[#16191f]">
                IAM user
              </p>
              <p className="mt-0.5 text-[12px] leading-4 text-[#545b64]">
                User within an account that performs daily tasks.
              </p>
            </div>
          </label>
        </fieldset>

        {sessionExpiredMessage ? (
          <div
            role="status"
            className="flex items-start gap-2 rounded-[3px] border border-[#8d6605] bg-[#fffaf0] p-2.5 text-[12px] leading-4 text-[#16191f]"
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
            className="flex items-start gap-2 rounded-[3px] border border-[#d13212] bg-[#fdf3f1] p-2.5 text-[12px] leading-4 text-[#16191f]"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-[#d13212]"
              aria-hidden="true"
            />
            <span>{formError}</span>
          </div>
        ) : null}

        <Input
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          placeholder={
            userType === "root" ? "admin@route53.local" : "iam-user@route53.local"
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
            autoComplete="current-password"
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
            className="absolute top-[27px] right-2 rounded-[2px] p-1 text-[#545b64] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3] disabled:opacity-50"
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
            {isSubmitting ? "Signing in..." : "Sign in"}
          </Button>
        </div>

        <div className="flex items-start gap-2 border-t border-[#eaeded] pt-3.5 text-[12px] leading-4 text-[#545b64]">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Local mock authentication secured via HttpOnly session cookies.
          </span>
        </div>
      </form>
    </div>
  );
}
