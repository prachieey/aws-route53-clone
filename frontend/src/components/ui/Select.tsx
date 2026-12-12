"use client";

import { useId } from "react";
import type { SelectHTMLAttributes } from "react";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  helperText?: string;
  error?: string;
  placeholder?: string;
  options: readonly SelectOption[];
}

export function Select({
  id,
  label,
  helperText,
  error,
  placeholder,
  options,
  required,
  className = "",
  ...props
}: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const errorId = `${selectId}-error`;
  const helperId = `${selectId}-helper`;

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
          htmlFor={selectId}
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
      <select
        id={selectId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={[
          "block w-full rounded border bg-white px-3 py-2 text-sm text-[#16191f]",
          "transition-colors focus:outline-none focus:ring-2 focus:ring-offset-0",
          error
            ? "border-[#d13212] focus:border-[#d13212] focus:ring-[#d13212]/25"
            : "border-[#879596] focus:border-[#0972d3] focus:ring-[#0972d3]/25",
          "disabled:cursor-not-allowed disabled:bg-[#f2f3f3] disabled:text-[#545b64]",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        {...props}
      >
        {placeholder && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.label}
          </option>
        ))}
      </select>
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
