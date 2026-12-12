import type { ReactNode } from "react";

export type BadgeVariant = "neutral" | "info" | "success" | "warning" | "danger";

export interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-[#eaeded] text-[#414d5c] border-[#d5dbdb]",
  info: "bg-[#e9f3fc] text-[#0972d3] border-[#99cbe8]",
  success: "bg-[#eaf5ec] text-[#037f0c] border-[#a9d9af]",
  warning: "bg-[#fdf3e7] text-[#8d4004] border-[#f2c48d]",
  danger: "bg-[#fdf0ed] text-[#d13212] border-[#f5b7aa]",
};

export function Badge({
  variant = "neutral",
  children,
  className = "",
}: BadgeProps) {
  return (
    <span
      className={[
        "inline-flex items-center rounded border px-2 py-0.5 text-xs font-semibold",
        VARIANT_CLASSES[variant],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </span>
  );
}
