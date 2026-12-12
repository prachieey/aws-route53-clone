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
    helperText ? helperId : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="text-sm font-semibold text-[#16191f]"
        >
          {label}
          {required && (
            <span className="ml-1 text-[#d13212]" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      <div className="relative">
        <input
          id={inputId}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={[
            "block w-full rounded border bg-white px-3 py-2 text-sm text-[#16191f]",
            "placeholder:text-[#687078] transition-colors",
            "focus:outline-none focus:ring-2 focus:ring-offset-0",
            error
              ? "border-[#d13212] focus:border-[#d13212] focus:ring-[#d13212]/25"
              : "border-[#879596] focus:border-[#0972d3] focus:ring-[#0972d3]/25",
            "disabled:cursor-not-allowed disabled:bg-[#f2f3f3] disabled:text-[#545b64]",
            rightAdornment ? "pr-10" : "",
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
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-[#d13212]">
          {error}
        </p>
      )}
      {helperText && !error && (
        <p id={helperId} className="text-xs text-[#545b64]">
          {helperText}
        </p>
      )}
    </div>
  );
}
