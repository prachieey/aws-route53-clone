"use client";

import Link from "next/link";
import { ArrowRight, Globe, ShieldCheck, Layers } from "lucide-react";
import { PageHeader } from "@/components/layout";
import { Badge } from "@/components/ui";
import { useAuth } from "@/features/auth";

export default function DashboardPage() {
  const { user } = useAuth();

  return (
    <div>
      <PageHeader
        breadcrumbs={[{ label: "Route 53" }, { label: "Dashboard" }]}
        title="Route 53 Dashboard"
        description={
          user
            ? `Signed in as ${user.full_name} (${user.email}). Manage your DNS Hosted Zones and Resource Record Sets.`
            : "Manage your DNS Hosted Zones and Resource Record Sets."
        }
        actions={
          <Link
            href="/hosted-zones"
            className="inline-flex items-center gap-1.5 rounded bg-[#ec7211] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[#d6640d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
          >
            <span>Open Hosted Zones</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <section className="rounded border border-[#d5dbdb] bg-white p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#16191f]">
              <Globe className="h-4 w-4 text-[#0972d3]" aria-hidden="true" />
              <h2>DNS Management</h2>
            </div>
            <Badge variant="info">Core</Badge>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#545b64]">
            Create and manage public or private Hosted Zones and all 9 standard
            DNS record types (A, AAAA, CNAME, TXT, MX, NS, PTR, SRV, CAA).
          </p>
          <div className="mt-4">
            <Link
              href="/hosted-zones"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0972d3] hover:underline"
            >
              <span>Go to Hosted Zones</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>

        <section className="rounded border border-[#d5dbdb] bg-white p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#16191f]">
              <ShieldCheck
                className="h-4 w-4 text-[#037f0c]"
                aria-hidden="true"
              />
              <h2>Session Security</h2>
            </div>
            <Badge variant="success">Active</Badge>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#545b64]">
            Authenticated via server-verified HttpOnly session cookies backed by
            persistent SQLite storage with owner-scoped resource isolation.
          </p>
        </section>

        <section className="rounded border border-[#d5dbdb] bg-white p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#16191f]">
              <Layers className="h-4 w-4 text-[#545b64]" aria-hidden="true" />
              <h2>Console Modules</h2>
            </div>
            <Badge variant="neutral">Shell</Badge>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#545b64]">
            Navigate between Dashboard, Hosted Zones, Traffic Policies, Health
            Checks, Resolver, and Profiles using the collapsible left sidebar.
          </p>
        </section>
      </div>
    </div>
  );
}
