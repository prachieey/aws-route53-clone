"use client";

import type { ReactNode } from "react";
import Box from "@cloudscape-design/components/box";
import Container from "@cloudscape-design/components/container";
import SpaceBetween from "@cloudscape-design/components/space-between";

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
  const inner = (
    <Box
      textAlign="center"
      color="inherit"
      padding={{ vertical: "xxl", horizontal: "l" }}
    >
      <SpaceBetween size="xs">
        {icon ? (
          <div className="mx-auto mb-1 flex h-10 w-10 items-center justify-center rounded-full bg-[#f2f3f3] text-[#414d5c]">
            {icon}
          </div>
        ) : null}
        <Box variant="h2" fontSize="heading-m" fontWeight="bold" color="inherit">
          {title}
        </Box>
        <Box variant="p" color="text-body-secondary">
          <span className="mx-auto block max-w-md">{description}</span>
        </Box>
        {action ? <Box padding={{ top: "xs" }}>{action}</Box> : null}
      </SpaceBetween>
    </Box>
  );

  if (embedded) {
    return <div className={className || undefined}>{inner}</div>;
  }

  return (
    <div className={className || undefined}>
      <Container>{inner}</Container>
    </div>
  );
}
