import type { ReactNode } from "react";
import { Inbox } from "lucide-react";

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className = "",
}: EmptyStateProps) {
  return (
    <div
      className={[
        "flex flex-col items-center justify-center rounded-md border border-[#d5dbdb] bg-white px-6 py-12 text-center",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#f2f3f3] text-[#545b64]">
        {icon ?? <Inbox className="h-5 w-5" aria-hidden="true" />}
      </div>
      <h2 className="text-base font-semibold text-[#16191f]">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-[#545b64]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
