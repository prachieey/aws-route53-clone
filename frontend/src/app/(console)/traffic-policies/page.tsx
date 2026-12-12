import Link from "next/link";
import { Info } from "lucide-react";
import { Breadcrumb } from "@/components/ui";

const TRAFFIC_POLICY_COLUMNS = [
  "Name",
  "Type",
  "Latest version",
  "Policy records",
  "Comment",
] as const;

export default function TrafficPoliciesPage() {
  return (
    <div className="space-y-3">
      <Breadcrumb
        items={[
          { label: "Route 53", href: "/" },
          { label: "Traffic Policies" },
        ]}
      />

      {/* AWS Informational Banner */}
      <div
        role="status"
        className="flex items-start gap-2.5 rounded-[3px] border border-[#0972d3] bg-[#f2f8fd] px-4 py-3 text-[13px] text-[#16191f]"
      >
        <Info
          className="mt-0.5 h-4 w-4 shrink-0 text-[#0972d3]"
          aria-hidden="true"
        />
        <div>
          <p className="font-bold text-[#16191f]">
            Simulated console module (not enabled in local clone)
          </p>
          <p className="mt-0.5 text-[#414d5c]">
            Visual traffic flow policies (weighted, latency, failover, and
            geolocation routing trees) are out of scope for this local clone.
            Simple routing records can be managed under{" "}
            <Link
              href="/hosted-zones"
              className="font-semibold text-[#0972d3] hover:underline"
            >
              Hosted Zones
            </Link>
            .
          </p>
        </div>
      </div>

      {/* AWS Route 53 Traffic Policies Table Container */}
      <section className="awsui-container overflow-hidden">
        <div className="border-b border-[#eaeded] bg-[#fafafa] px-4 py-3.5">
          <h1 className="text-[18px] leading-6 font-bold tracking-[-0.01em] text-[#16191f]">
            Traffic policies (0)
          </h1>
          <p className="mt-1 text-[13px] leading-5 text-[#545b64]">
            Manage visual routing trees for weighted, latency, failover, and
            geolocation traffic flow.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full border-collapse text-left text-[13px]">
            <thead className="border-b border-[#eaeded] bg-white text-[12px] font-bold text-[#414d5c]">
              <tr>
                {TRAFFIC_POLICY_COLUMNS.map((col) => (
                  <th
                    key={col}
                    scope="col"
                    className="whitespace-nowrap border-r border-[#eaeded] px-4 py-2.5 last:border-r-0"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
          </table>
        </div>

        <div className="px-6 py-10 text-center">
          <p className="text-[14px] font-bold text-[#16191f]">
            No traffic policies
          </p>
          <p className="mt-1 text-[13px] text-[#545b64]">
            Traffic policy authoring is disabled in this local Route 53 clone.
          </p>
        </div>
      </section>
    </div>
  );
}
