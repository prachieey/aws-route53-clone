import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
  retryLabel = "Try again",
  className = "",
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={[
        "flex flex-col gap-3 rounded-[12px] border border-[#d13212] bg-[#fdf3f1] px-4 py-3 text-[13px] text-[#16191f] sm:flex-row sm:items-center sm:justify-between",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle
          className="mt-0.5 h-4 w-4 shrink-0 text-[#d13212]"
          aria-hidden="true"
        />
        <div className="flex-1">
          <p className="font-bold text-[#16191f]">{title}</p>
          <p className="mt-0.5 text-[13px] text-[#414d5c]">{message}</p>
        </div>
      </div>
      {onRetry && (
        <div className="shrink-0">
          <Button variant="secondary" size="sm" onClick={onRetry}>
            {retryLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
