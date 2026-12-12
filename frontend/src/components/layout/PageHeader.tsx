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
    <div className="mb-5 space-y-2">
      <Breadcrumb items={breadcrumbs} />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="break-words text-[24px] leading-8 font-bold tracking-[-0.015em] text-[#16191f]">
            {title}
          </h1>
          {description ? (
            <p className="mt-1 max-w-3xl text-[13px] leading-5 text-[#545b64]">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  );
}
