import type { ReactNode } from "react";

export type BadgeVariant = "neutral" | "info" | "success" | "warning" | "danger";

export interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-[#414d5c] text-white border-[#414d5c]",
  info: "bg-[#0972d3] text-white border-[#0972d3]",
  success: "bg-[#037f0c] text-white border-[#037f0c]",
  warning: "bg-[#8d6605] text-white border-[#8d6605]",
  danger: "bg-[#d91515] text-white border-[#d91515]",
};

export function Badge({
  variant = "neutral",
  children,
  className = "",
}: BadgeProps) {
  return (
    <span
      className={[
        "inline-flex items-center rounded-[4px] border px-2 py-0.5 text-[12px] leading-4 font-bold tracking-[0.01em]",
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
