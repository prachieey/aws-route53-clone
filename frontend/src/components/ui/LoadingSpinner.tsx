"use client";

import Spinner from "@cloudscape-design/components/spinner";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Box from "@cloudscape-design/components/box";

export interface LoadingSpinnerProps {
  size?: "sm" | "md" | "lg";
  label?: string;
  className?: string;
}

const SIZE_MAP = {
  sm: "normal",
  md: "normal",
  lg: "large",
} as const;

export function LoadingSpinner({
  size = "md",
  label = "Loading...",
  className = "",
}: LoadingSpinnerProps) {
  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex items-center ${className}`}
    >
      <SpaceBetween direction="horizontal" size="xs" alignItems="center">
        <Spinner size={SIZE_MAP[size]} />
        <Box color="text-body-secondary" fontSize="body-m">
          {label}
        </Box>
      </SpaceBetween>
    </span>
  );
}

export interface LoadingStateProps {
  message?: string;
  fullPage?: boolean;
}

export function LoadingState({
  message = "Loading console...",
  fullPage = false,
}: LoadingStateProps) {
  return (
    <div
      className={[
        "flex w-full items-center justify-center",
        fullPage ? "min-h-screen bg-[#f2f3f3]" : "min-h-[200px]",
      ].join(" ")}
    >
      <LoadingSpinner size="lg" label={message} />
    </div>
  );
}
