import { GitBranch } from "lucide-react";
import { PageHeader } from "@/components/layout";
import { Badge, EmptyState } from "@/components/ui";

export default function TrafficPoliciesPage() {
  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: "Route 53", href: "/" },
          { label: "Traffic Policies" },
        ]}
        title="Traffic Policies"
        description="Manage visual routing trees for weighted, latency, failover, and geolocation traffic flow."
        actions={<Badge variant="neutral">Console Preview</Badge>}
      />

      <div className="rounded border border-[#d5dbdb] bg-white">
        <EmptyState
          icon={<GitBranch className="h-6 w-6" />}
          title="Traffic Policies are not enabled in this mock console"
          description="This Route 53 clone focuses on Hosted Zones and Simple routing DNS Resource Record Sets."
        />
      </div>
    </div>
  );
}
