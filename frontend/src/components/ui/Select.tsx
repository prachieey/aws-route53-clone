"use client";

import { useId } from "react";
import type { SelectHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";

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
    helperText && !error ? helperId : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="w-full">
      {label ? (
        <label
          htmlFor={selectId}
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
        <select
          id={selectId}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={[
            "block h-[30px] w-full appearance-none rounded-[4px] border bg-white py-1 pr-8 pl-2.5 text-[12px] leading-4 text-[#16191f]",
            "transition-colors focus:outline-none focus:ring-2 focus:ring-offset-0",
            error
              ? "border-[#d13212] focus:border-[#d13212] focus:ring-[#d13212]/25"
              : "border-[#879596] focus:border-[#0972d3] focus:ring-[#0972d3]/25",
            "disabled:cursor-not-allowed disabled:border-[#d5dbdb] disabled:bg-[#f2f3f3] disabled:text-[#545b64]",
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
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-2 h-3.5 w-3.5 -translate-y-1/2 text-[#0972d3]"
          aria-hidden="true"
        />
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
