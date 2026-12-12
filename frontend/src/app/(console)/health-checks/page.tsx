import { Activity } from "lucide-react";
import { PageHeader } from "@/components/layout";
import { Badge, EmptyState } from "@/components/ui";

export default function HealthChecksPage() {
  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: "Route 53", href: "/" },
          { label: "Health Checks" },
        ]}
        title="Health Checks"
        description="Monitor the health of web applications, servers, and DNS failover endpoints."
        actions={<Badge variant="neutral">Console Preview</Badge>}
      />

      <div className="rounded border border-[#d5dbdb] bg-white">
        <EmptyState
          icon={<Activity className="h-6 w-6" />}
          title="Health Checks are not enabled in this mock console"
          description="External endpoint probing is out of scope for the local SQLite Route 53 clone."
        />
      </div>
    </div>
  );
}
