import { Globe } from "lucide-react";
import { PageHeader } from "@/components/layout";
import { Badge, EmptyState } from "@/components/ui";

export default function HostedZonesPage() {
  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: "Route 53", href: "/" },
          { label: "Hosted Zones" },
        ]}
        title="Hosted Zones"
        description="A hosted zone is a container for records that define how you want to route traffic for a domain."
        actions={<Badge variant="info">Milestone 6</Badge>}
      />

      <div className="rounded border border-[#d5dbdb] bg-white">
        <EmptyState
          icon={<Globe className="h-6 w-6" />}
          title="Hosted Zones console UI is scheduled for Milestone 6"
          description="The backend Hosted Zones and DNS Records APIs are ready. Full Hosted Zone CRUD, search, pagination, and DNS record management will be connected in the next milestone."
        />
      </div>
    </div>
  );
}
