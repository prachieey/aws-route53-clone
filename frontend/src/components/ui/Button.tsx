"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[#ec7211] text-white border border-[#ec7211] hover:bg-[#eb5f07] hover:border-[#eb5f07] active:bg-[#c85103] focus-visible:ring-[#0972d3]",
  secondary:
    "bg-white text-[#16191f] border border-[#545b64] hover:bg-[#fafafa] hover:border-[#16191f] active:bg-[#eaeded] focus-visible:ring-[#0972d3]",
  ghost:
    "bg-transparent text-[#16191f] border border-transparent hover:bg-[#eaeded] active:bg-[#d5dbdb] focus-visible:ring-[#0972d3]",
  danger:
    "bg-[#d13212] text-white border border-[#d13212] hover:bg-[#b52a0e] hover:border-[#b52a0e] active:bg-[#99220a] focus-visible:ring-[#d13212]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-[28px] px-3 text-[12px] leading-4 gap-1.5",
  md: "h-[32px] px-4 text-[13px] leading-5 gap-1.5",
  lg: "h-[34px] px-5 text-[14px] leading-5 gap-2",
};

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  disabled,
  leftIcon,
  rightIcon,
  className = "",
  type = "button",
  children,
  ...props
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={[
        "inline-flex items-center justify-center rounded-[3px] font-bold tracking-[0.005em] transition-colors whitespace-nowrap",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1",
        "disabled:cursor-not-allowed disabled:opacity-55",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      ) : (
        leftIcon && <span aria-hidden="true">{leftIcon}</span>
      )}
      <span>{children}</span>
      {!loading && rightIcon && <span aria-hidden="true">{rightIcon}</span>}
    </button>
  );
}
