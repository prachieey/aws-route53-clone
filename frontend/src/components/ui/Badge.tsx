"use client";

import type { ReactNode } from "react";
import CloudscapeBadge, {
  type BadgeProps as CloudscapeBadgeProps,
} from "@cloudscape-design/components/badge";

export type BadgeVariant = "neutral" | "info" | "success" | "warning" | "danger";

export interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}

const COLOR_MAP: Record<BadgeVariant, CloudscapeBadgeProps["color"]> = {
  neutral: "grey",
  info: "blue",
  success: "green",
  warning: "severity-medium",
  danger: "red",
};

export function Badge({
  variant = "neutral",
  children,
  className = "",
}: BadgeProps) {
  return (
    <span className={className || undefined}>
      <CloudscapeBadge color={COLOR_MAP[variant]}>{children}</CloudscapeBadge>
    </span>
  );
}
