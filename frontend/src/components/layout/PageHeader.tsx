import type { ReactNode } from "react";
import { Breadcrumb, type BreadcrumbItem } from "@/components/ui";

export interface PageHeaderProps {
  breadcrumbs: readonly BreadcrumbItem[];
  title: string;
  description?: string;
  actions?: ReactNode;
}

export function PageHeader({
  breadcrumbs,
  title,
  description,
  actions,
}: PageHeaderProps) {
  return (
    <div className="mb-4 space-y-1.5">
      <Breadcrumb items={breadcrumbs} />
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="break-words text-[22px] leading-7 font-bold tracking-[-0.01em] text-[#16191f]">
            {title}
          </h1>
          {description ? (
            <p className="mt-0.5 text-[13px] leading-5 text-[#545b64]">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
    </div>
  );
}
