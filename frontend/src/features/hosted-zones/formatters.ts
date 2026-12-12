export function formatTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(date);
}

export function formatZoneTypeLabel(zoneType: "public" | "private"): string {
  return zoneType === "public" ? "Public" : "Private";
}

export function formatRecordCountLabel(count: number): string {
  return count === 1 ? "1 record" : `${count} records`;
}
