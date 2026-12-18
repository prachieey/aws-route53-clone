"use client";

import { useId } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  rightAdornment?: ReactNode;
}

export function Input({
  id,
  label,
  helperText,
  error,
  required,
  rightAdornment,
  className = "",
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const helperId = `${inputId}-helper`;

  const describedBy = [
    error ? errorId : null,
    helperText && !error ? helperId : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="w-full">
      {label ? (
        <label
          htmlFor={inputId}
          className="mb-1 block text-[12px] leading-4 font-semibold text-[#16191f]"
        >
          {label}
          {required && (
            <span className="ml-0.5 text-[#d13212]" aria-hidden="true">
              *
            </span>
          )}
        </label>
      ) : null}
      <div className="relative">
        <input
          id={inputId}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={[
            "block h-[32px] w-full rounded-[4px] border bg-white px-2.5 py-1 text-[13px] leading-5 text-[#16191f]",
            "placeholder:text-[#687078] transition-colors",
            "focus:outline-none focus:ring-2 focus:ring-offset-0",
            error
              ? "border-[#d13212] focus:border-[#d13212] focus:ring-[#d13212]/25"
              : "border-[#879596] focus:border-[#0972d3] focus:ring-[#0972d3]/25",
            "disabled:cursor-not-allowed disabled:border-[#d5dbdb] disabled:bg-[#f2f3f3] disabled:text-[#545b64]",
            rightAdornment ? "pr-9" : "",
            className,
          ]
            .filter(Boolean)
            .join(" ")}
          {...props}
        />
        {rightAdornment && (
          <div className="absolute inset-y-0 right-0 flex items-center pr-2">
            {rightAdornment}
          </div>
        )}
      </div>
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="mt-1 text-[12px] leading-4 text-[#d13212]"
        >
          {error}
        </p>
      ) : helperText ? (
        <p id={helperId} className="mt-1 text-[11px] leading-4 text-[#545b64]">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}
