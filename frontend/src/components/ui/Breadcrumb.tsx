"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export interface BreadcrumbProps {
  items: readonly BreadcrumbItem[];
  className?: string;
}

export function Breadcrumb({ items, className = "" }: BreadcrumbProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <nav aria-label="Breadcrumb" className={className || undefined}>
      <ol className="flex flex-wrap items-center gap-1 text-[12px] leading-4">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.label}-${idx}`} className="inline-flex items-center gap-1">
              {idx > 0 ? (
                <ChevronRight
                  className="h-3.5 w-3.5 text-[#879596]"
                  aria-hidden="true"
                />
              ) : null}
              {!isLast && item.href ? (
                <Link
                  href={item.href}
                  className="font-medium text-[#0972d3] underline decoration-[#0972d3]/60 underline-offset-2 hover:text-[#033160]"
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  aria-current={isLast ? "page" : undefined}
                  className="font-medium text-[#16191f]"
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
