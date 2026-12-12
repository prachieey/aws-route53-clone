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
        "flex flex-col gap-3 rounded-md border border-[#d13212]/40 bg-[#fdf0ed] p-4 text-sm text-[#16191f]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle
          className="mt-0.5 h-5 w-5 shrink-0 text-[#d13212]"
          aria-hidden="true"
        />
        <div className="flex-1">
          <p className="font-semibold text-[#99220a]">{title}</p>
          <p className="mt-0.5 text-[#16191f]">{message}</p>
        </div>
      </div>
      {onRetry && (
        <div>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            {retryLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
