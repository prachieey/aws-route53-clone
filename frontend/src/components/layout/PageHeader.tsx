"use client";

import type { ReactNode } from "react";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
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
    <div className="mb-5">
      <SpaceBetween size="xs">
        <Breadcrumb items={breadcrumbs} />
        <Header variant="h1" description={description} actions={actions}>
          {title}
        </Header>
      </SpaceBetween>
    </div>
  );
}
