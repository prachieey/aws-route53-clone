import { HostedZoneDetailView } from "@/features/hosted-zones";

interface HostedZoneDetailPageProps {
  params: Promise<{ zoneId: string }>;
}

export default async function HostedZoneDetailPage({
  params,
}: HostedZoneDetailPageProps) {
  const { zoneId } = await params;
  let decodedZoneId = zoneId;
  try {
    decodedZoneId = decodeURIComponent(zoneId);
  } catch {
    // Keep raw zoneId if percent-encoding is malformed; detail view will render 404 state.
  }
  return <HostedZoneDetailView zoneId={decodedZoneId} />;
}
