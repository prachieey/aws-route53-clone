"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Eye, EyeOff, Globe, Lock } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { Button, Input } from "@/components/ui";
import { useAuth } from "./AuthProvider";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
    <div className="w-full max-w-md rounded border border-[#d5dbdb] bg-white shadow-sm">
      <div className="border-b border-[#eaeded] bg-[#232f3e] px-6 py-5 text-white rounded-t">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded bg-[#ff9900] text-[#16191f]">
            <Globe className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium tracking-wide text-[#d5dbdb] uppercase">
              AWS Route 53 Clone
            </p>
            <h1 className="text-lg font-semibold leading-tight text-white">
              Sign in to the DNS Console
            </h1>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4 px-6 py-6">
        {sessionExpiredMessage ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded border border-[#b86e00] bg-[#fffaf0] p-3 text-xs text-[#16191f]"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-[#b86e00]"
              aria-hidden="true"
            />
            <span>{sessionExpiredMessage}</span>
          </div>
        ) : null}

        {formError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded border border-[#d13212] bg-[#fdf3f1] p-3 text-xs text-[#16191f]"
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
          placeholder="you@example.com"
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
            className="pr-10"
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
            className="absolute top-[29px] right-2.5 rounded p-1 text-[#545b64] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3] disabled:opacity-50"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <Button
          type="submit"
          variant="primary"
          size="md"
          loading={isSubmitting}
          className="w-full"
        >
          {isSubmitting ? "Signing in..." : "Sign in"}
        </Button>

        <div className="flex items-center gap-2 border-t border-[#eaeded] pt-4 text-xs text-[#545b64]">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Sessions are secured via HttpOnly cookies managed by the backend API.
          </span>
        </div>
      </form>
    </div>
  );
}
