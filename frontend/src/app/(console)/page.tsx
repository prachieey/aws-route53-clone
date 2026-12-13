"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { PageHeader } from "@/components/layout";
import { Button } from "@/components/ui";
import { useAuth } from "@/features/auth";
import {
  formatZoneTypeLabel,
  listHostedZones,
  type HostedZone,
} from "@/features/hosted-zones";
import { getHealthChecksSummary } from "@/features/health-checks";
import { listProfiles } from "@/features/profiles";
import { listResolverEndpoints, listResolverRules } from "@/features/resolver";
import { listTrafficPolicies } from "@/features/traffic-policies";

type GetStartedAction = "hosted-zones" | "records" | "health-checks";

const RECORD_TYPE_SUMMARY = [
  { type: "A", desc: "IPv4 address" },
  { type: "AAAA", desc: "IPv6 address" },
  { type: "CNAME", desc: "Canonical name" },
  { type: "TXT", desc: "Text / SPF / DKIM" },
  { type: "MX", desc: "Mail exchange" },
  { type: "NS", desc: "Name servers" },
  { type: "PTR", desc: "Pointer record" },
  { type: "SRV", desc: "Service locator" },
  { type: "CAA", desc: "Cert authority" },
] as const;

export default function DashboardPage() {
  const { user } = useAuth();
  const router = useRouter();

  const [zones, setZones] = useState<HostedZone[]>([]);
  const [totalZones, setTotalZones] = useState<number | null>(null);
  const [isLoadingZones, setIsLoadingZones] = useState(true);
  const [moduleCounts, setModuleCounts] = useState({
    trafficPolicies: 0,
    healthChecks: 0,
    healthyChecks: 0,
    resolverEndpoints: 0,
    resolverRules: 0,
    profiles: 0,
  });
  const [selectedAction, setSelectedAction] =
    useState<GetStartedAction>("hosted-zones");

  useEffect(() => {
    let active = true;
    async function loadSummary() {
      try {
        const [zonesRes, tpRes, hcRes, epRes, ruleRes, profRes] =
          await Promise.allSettled([
            listHostedZones({
              page: 1,
              page_size: 50,
              sort_by: "updated_at",
              sort_order: "desc",
            }),
            listTrafficPolicies({ page: 1, page_size: 1 }),
            getHealthChecksSummary(),
            listResolverEndpoints({ page: 1, page_size: 1 }),
            listResolverRules({ page: 1, page_size: 1 }),
            listProfiles({ page: 1, page_size: 1 }),
          ]);
        if (!active) {
          return;
        }
        if (zonesRes.status === "fulfilled") {
          setZones(zonesRes.value.items);
          setTotalZones(zonesRes.value.total);
        } else {
          setTotalZones(0);
        }
        setModuleCounts({
          trafficPolicies:
            tpRes.status === "fulfilled" ? tpRes.value.total : 0,
          healthChecks: hcRes.status === "fulfilled" ? hcRes.value.total : 0,
          healthyChecks:
            hcRes.status === "fulfilled" ? hcRes.value.healthy : 0,
          resolverEndpoints:
            epRes.status === "fulfilled" ? epRes.value.total : 0,
          resolverRules:
            ruleRes.status === "fulfilled" ? ruleRes.value.total : 0,
          profiles: profRes.status === "fulfilled" ? profRes.value.total : 0,
        });
      } finally {
        if (active) {
          setIsLoadingZones(false);
        }
      }
    }
    void loadSummary();
    return () => {
      active = false;
    };
  }, []);

  const publicCount = zones.filter((z) => z.zone_type === "public").length;
  const privateCount = zones.filter((z) => z.zone_type === "private").length;
  const totalRecords = zones.reduce((sum, z) => sum + z.record_count, 0);

  const handleGetStarted = () => {
    if (selectedAction === "health-checks") {
      router.push("/health-checks");
      return;
    }
    const firstZone = zones[0];
    if (selectedAction === "records" && firstZone) {
      router.push(`/hosted-zones/${encodeURIComponent(firstZone.id)}`);
      return;
    }
    router.push("/hosted-zones?create=1");
  };

  return (
    <div className="space-y-4">
      <PageHeader
        breadcrumbs={[{ label: "Route 53" }, { label: "Dashboard" }]}
        title="Route 53"
        description="Highly available and scalable cloud Domain Name System (DNS) web service."
        actions={
          <Button
            type="button"
            variant="primary"
            onClick={() => router.push("/hosted-zones?create=1")}
          >
            Create hosted zone
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Left 2/3 Column: DNS Management Summary + Get Started */}
        <div className="space-y-4 lg:col-span-2">
          {/* DNS Management Container */}
          <section className="awsui-container overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eaeded] bg-white px-5 py-3.5">
              <div>
                <h2 className="text-[18px] leading-6 font-bold tracking-[-0.01em] text-[#16191f]">
                  DNS management
                </h2>
                <p className="mt-0.5 text-[12px] text-[#545b64]">
                  Summary of your Route 53 hosted zones and resource record sets
                </p>
              </div>
              <Link
                href="/hosted-zones"
                className="text-[13px] font-bold text-[#0972d3] hover:text-[#033160] hover:underline"
              >
                View hosted zones
              </Link>
            </div>

            <div className="grid grid-cols-2 divide-y divide-[#eaeded] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="px-5 py-4">
                <p className="text-[12px] font-semibold text-[#545b64]">
                  Hosted zones
                </p>
                <Link
                  href="/hosted-zones"
                  className="mt-1 inline-block text-[28px] leading-8 font-bold tabular-nums text-[#0972d3] hover:text-[#033160] hover:underline"
                >
                  {isLoadingZones ? "—" : (totalZones ?? 0)}
                </Link>
              </div>
              <div className="px-5 py-4">
                <p className="text-[12px] font-semibold text-[#545b64]">
                  Public zones
                </p>
                <p className="mt-1 text-[28px] leading-8 font-bold tabular-nums text-[#16191f]">
                  {isLoadingZones ? "—" : publicCount}
                </p>
              </div>
              <div className="px-5 py-4">
                <p className="text-[12px] font-semibold text-[#545b64]">
                  Private zones
                </p>
                <p className="mt-1 text-[28px] leading-8 font-bold tabular-nums text-[#16191f]">
                  {isLoadingZones ? "—" : privateCount}
                </p>
              </div>
              <div className="px-5 py-4">
                <p className="text-[12px] font-semibold text-[#545b64]">
                  DNS records
                </p>
                <p className="mt-1 text-[28px] leading-8 font-bold tabular-nums text-[#16191f]">
                  {isLoadingZones ? "—" : totalRecords}
                </p>
              </div>
            </div>

            {/* Recent Hosted Zones */}
            {!isLoadingZones && zones.length > 0 ? (
              <div className="border-t border-[#eaeded] px-5 py-3.5">
                <h3 className="mb-2 text-[12px] font-bold tracking-wide text-[#545b64] uppercase">
                  Recently updated hosted zones
                </h3>
                <ul className="divide-y divide-[#eaeded]" role="list">
                  {zones.slice(0, 5).map((zone) => (
                    <li
                      key={zone.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-[13px]"
                    >
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/hosted-zones/${encodeURIComponent(zone.id)}`}
                          className="font-semibold text-[#0972d3] hover:text-[#033160] hover:underline"
                        >
                          {zone.name}
                        </Link>
                        <span className="font-mono text-[12px] text-[#545b64]">
                          {zone.id}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[12px] text-[#545b64]">
                        <span>{formatZoneTypeLabel(zone.zone_type)}</span>
                        <span className="tabular-nums">
                          {zone.record_count}{" "}
                          {zone.record_count === 1 ? "record" : "records"}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          {/* Simulated Route 53 Modules Summary */}
          <section className="awsui-container overflow-hidden">
            <div className="border-b border-[#eaeded] bg-white px-5 py-3.5">
              <h2 className="text-[18px] leading-6 font-bold tracking-[-0.01em] text-[#16191f]">
                Simulated Route 53 modules
              </h2>
              <p className="mt-0.5 text-[12px] text-[#545b64]">
                Live counts of your locally persisted simulated Route 53 resources
              </p>
            </div>
            <div className="grid grid-cols-2 divide-y divide-[#eaeded] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="px-5 py-4">
                <p className="text-[12px] font-semibold text-[#545b64]">
                  Traffic policies
                </p>
                <Link
                  href="/traffic-policies"
                  className="mt-1 inline-block text-[24px] leading-8 font-bold tabular-nums text-[#0972d3] hover:text-[#033160] hover:underline"
                >
                  {isLoadingZones ? "—" : moduleCounts.trafficPolicies}
                </Link>
              </div>
              <div className="px-5 py-4">
                <p className="text-[12px] font-semibold text-[#545b64]">
                  Health checks
                </p>
                <Link
                  href="/health-checks"
                  className="mt-1 inline-block text-[24px] leading-8 font-bold tabular-nums text-[#0972d3] hover:text-[#033160] hover:underline"
                >
                  {isLoadingZones ? "—" : moduleCounts.healthChecks}
                </Link>
                <p className="text-[11px] text-[#545b64]">
                  {isLoadingZones ? "" : `${moduleCounts.healthyChecks} healthy`}
                </p>
              </div>
              <div className="px-5 py-4">
                <p className="text-[12px] font-semibold text-[#545b64]">
                  Resolver
                </p>
                <Link
                  href="/resolver"
                  className="mt-1 inline-block text-[24px] leading-8 font-bold tabular-nums text-[#0972d3] hover:text-[#033160] hover:underline"
                >
                  {isLoadingZones
                    ? "—"
                    : moduleCounts.resolverEndpoints +
                      moduleCounts.resolverRules}
                </Link>
                <p className="text-[11px] text-[#545b64]">
                  {isLoadingZones
                    ? ""
                    : `${moduleCounts.resolverEndpoints} ep · ${moduleCounts.resolverRules} rules`}
                </p>
              </div>
              <div className="px-5 py-4">
                <p className="text-[12px] font-semibold text-[#545b64]">
                  Profiles
                </p>
                <Link
                  href="/profiles"
                  className="mt-1 inline-block text-[24px] leading-8 font-bold tabular-nums text-[#0972d3] hover:text-[#033160] hover:underline"
                >
                  {isLoadingZones ? "—" : moduleCounts.profiles}
                </Link>
              </div>
            </div>
          </section>

          {/* Route 53 Classic "Get Started" Container */}
          <section className="awsui-container overflow-hidden">
            <div className="border-b border-[#eaeded] bg-white px-5 py-3.5">
              <h2 className="text-[18px] leading-6 font-bold tracking-[-0.01em] text-[#16191f]">
                Get started
              </h2>
              <p className="mt-0.5 text-[12px] text-[#545b64]">
                Choose a workflow to configure DNS routing in Route 53
              </p>
            </div>

            <div className="space-y-2.5 px-5 py-4">
              <label
                className={`flex cursor-pointer items-start gap-2.5 rounded-[10px] border px-3.5 py-3 transition-colors ${
                  selectedAction === "hosted-zones"
                    ? "border-[#0972d3] bg-[#f2f8fd]"
                    : "border-[#eaeded] bg-white hover:bg-[#fafafa]"
                }`}
              >
                <input
                  type="radio"
                  name="route53-get-started"
                  value="hosted-zones"
                  checked={selectedAction === "hosted-zones"}
                  onChange={() => setSelectedAction("hosted-zones")}
                  className="mt-0.5 h-4 w-4 accent-[#0972d3]"
                />
                <span className="block">
                  <span className="block text-[13px] font-bold text-[#16191f]">
                    Create hosted zone
                  </span>
                  <span className="mt-0.5 block text-[12px] text-[#545b64]">
                    Create a public or private hosted zone container to define
                    how you want to route traffic for a domain and its
                    subdomains.
                  </span>
                </span>
              </label>

              <label
                className={`flex cursor-pointer items-start gap-2.5 rounded-[10px] border px-3.5 py-3 transition-colors ${
                  selectedAction === "records"
                    ? "border-[#0972d3] bg-[#f2f8fd]"
                    : "border-[#eaeded] bg-white hover:bg-[#fafafa]"
                }`}
              >
                <input
                  type="radio"
                  name="route53-get-started"
                  value="records"
                  checked={selectedAction === "records"}
                  onChange={() => setSelectedAction("records")}
                  className="mt-0.5 h-4 w-4 accent-[#0972d3]"
                />
                <span className="block">
                  <span className="block text-[13px] font-bold text-[#16191f]">
                    Manage DNS resource record sets
                  </span>
                  <span className="mt-0.5 block text-[12px] text-[#545b64]">
                    Add, edit, search, and validate all 9 standard DNS record
                    types (A, AAAA, CNAME, TXT, MX, NS, PTR, SRV, CAA).
                  </span>
                </span>
              </label>

              <label
                className={`flex cursor-pointer items-start gap-2.5 rounded-[10px] border px-3.5 py-3 transition-colors ${
                  selectedAction === "health-checks"
                    ? "border-[#0972d3] bg-[#f2f8fd]"
                    : "border-[#eaeded] bg-white hover:bg-[#fafafa]"
                }`}
              >
                <input
                  type="radio"
                  name="route53-get-started"
                  value="health-checks"
                  checked={selectedAction === "health-checks"}
                  onChange={() => setSelectedAction("health-checks")}
                  className="mt-0.5 h-4 w-4 accent-[#0972d3]"
                />
                <span className="block">
                  <span className="block text-[13px] font-bold text-[#16191f]">
                    Explore Route 53 availability monitoring
                  </span>
                  <span className="mt-0.5 block text-[12px] text-[#545b64]">
                    Inspect Health Checks, Traffic Policies, Resolver, and
                    Profiles in the Route 53 console navigation.
                  </span>
                </span>
              </label>

              <div className="flex justify-end pt-1.5">
                <Button
                  type="button"
                  variant="primary"
                  onClick={handleGetStarted}
                >
                  Get started
                </Button>
              </div>
            </div>
          </section>
        </div>

        {/* Right 1/3 Column: Supported Record Types & Service Details */}
        <div className="space-y-4">
          <section className="awsui-container overflow-hidden">
            <div className="border-b border-[#eaeded] bg-white px-5 py-3.5">
              <h2 className="text-[16px] leading-5 font-bold text-[#16191f]">
                Supported DNS record types
              </h2>
            </div>
            <div className="divide-y divide-[#eaeded] px-5 py-1.5">
              {RECORD_TYPE_SUMMARY.map((item) => (
                <div
                  key={item.type}
                  className="flex items-center justify-between py-2 text-[12px]"
                >
                  <span className="inline-flex min-w-[54px] items-center justify-center rounded-[4px] border border-[#d5dbdb] bg-[#fafafa] px-2 py-0.5 font-mono text-[11px] font-bold text-[#16191f]">
                    {item.type}
                  </span>
                  <span className="text-[#414d5c]">{item.desc}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="awsui-container overflow-hidden">
            <div className="border-b border-[#eaeded] bg-white px-5 py-3.5">
              <h2 className="text-[16px] leading-5 font-bold text-[#16191f]">
                Console status
              </h2>
            </div>
            <dl className="divide-y divide-[#eaeded] px-5 text-[12px]">
              <div className="py-2.5">
                <dt className="text-[#545b64]">Signed-in account</dt>
                <dd className="mt-0.5 font-semibold text-[#16191f]">
                  {user ? `${user.full_name} (${user.email})` : "—"}
                </dd>
              </div>
              <div className="py-2.5">
                <dt className="text-[#545b64]">Session protection</dt>
                <dd className="mt-0.5 flex items-center gap-1.5 font-semibold text-[#037f0c]">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Active (HttpOnly cookie)</span>
                </dd>
              </div>
              <div className="py-2.5">
                <dt className="text-[#545b64]">Region scope</dt>
                <dd className="mt-0.5 font-semibold text-[#16191f]">
                  Global (Route 53)
                </dd>
              </div>
              <div className="py-2.5">
                <dt className="text-[#545b64]">Documentation</dt>
                <dd className="mt-0.5">
                  <Link
                    href="/hosted-zones"
                    className="inline-flex items-center gap-1 font-semibold text-[#0972d3] hover:underline"
                  >
                    <span>Working with hosted zones</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
