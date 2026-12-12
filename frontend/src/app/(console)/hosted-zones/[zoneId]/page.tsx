import { HostedZoneDetailView } from "@/features/hosted-zones";

interface HostedZoneDetailPageProps {
  params: Promise<{ zoneId: string }>;
}

export default async function HostedZoneDetailPage({
  params,
}: HostedZoneDetailPageProps) {
  const { zoneId } = await params;
  return <HostedZoneDetailView zoneId={decodeURIComponent(zoneId)} />;
}
