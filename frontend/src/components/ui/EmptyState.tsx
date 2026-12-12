import type { ReactNode } from "react";

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
  embedded?: boolean;
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  embedded = false,
  className = "",
}: EmptyStateProps) {
  return (
    <div
      className={[
        embedded ? "bg-white" : "awsui-container",
        "flex flex-col items-center justify-center px-6 py-12 text-center",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {icon ? (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#f2f3f3] text-[#414d5c]">
          {icon}
        </div>
      ) : null}
      <h2 className="text-[16px] leading-5 font-bold text-[#000716]">
        {title}
      </h2>
      <p className="mt-1.5 max-w-md text-[14px] leading-5 text-[#5f6b7a]">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
