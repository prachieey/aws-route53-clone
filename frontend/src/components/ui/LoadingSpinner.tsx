import { Loader2 } from "lucide-react";

export interface LoadingSpinnerProps {
  size?: "sm" | "md" | "lg";
  label?: string;
  className?: string;
}

const SIZE_MAP = {
  sm: "h-4 w-4",
  md: "h-6 w-6",
  lg: "h-8 w-8",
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
      className={`inline-flex items-center gap-2 text-sm text-[#545b64] ${className}`}
    >
      <Loader2
        className={`${SIZE_MAP[size]} animate-spin text-[#0972d3]`}
        aria-hidden="true"
      />
      <span>{label}</span>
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
