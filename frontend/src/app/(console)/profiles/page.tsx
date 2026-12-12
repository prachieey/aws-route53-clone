import { Shield } from "lucide-react";
import { PageHeader } from "@/components/layout";
import { Badge, EmptyState } from "@/components/ui";

export default function ProfilesPage() {
  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: "Route 53", href: "/" },
          { label: "Profiles" },
        ]}
        title="Profiles"
        description="Group private hosted zone associations, resolver rules, and DNS firewall rule groups across VPCs."
        actions={<Badge variant="neutral">Console Preview</Badge>}
      />

      <div className="rounded border border-[#d5dbdb] bg-white">
        <EmptyState
          icon={<Shield className="h-6 w-6" />}
          title="Route 53 Profiles are not enabled in this mock console"
          description="Multi-VPC profile sharing is out of scope for this local Route 53 clone."
        />
      </div>
    </div>
  );
}
