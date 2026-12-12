import { Network } from "lucide-react";
import { PageHeader } from "@/components/layout";
import { Badge, EmptyState } from "@/components/ui";

export default function ResolverPage() {
  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: "Route 53", href: "/" },
          { label: "Resolver" },
        ]}
        title="Resolver"
        description="Manage hybrid DNS forwarding rules and inbound/outbound VPC resolver endpoints."
        actions={<Badge variant="neutral">Console Preview</Badge>}
      />

      <div className="rounded border border-[#d5dbdb] bg-white">
        <EmptyState
          icon={<Network className="h-6 w-6" />}
          title="Route 53 Resolver is not enabled in this mock console"
          description="Live DNS resolution infrastructure is out of scope for this assignment."
        />
      </div>
    </div>
  );
}
