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
    <div className="mb-6 space-y-2">
      <Breadcrumb items={breadcrumbs} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#16191f]">
            {title}
          </h1>
          {description ? (
            <p className="mt-1 text-sm text-[#545b64]">{description}</p>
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
