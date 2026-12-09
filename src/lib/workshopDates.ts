/** Workshop dates always read in UK time, e.g. "9 Dec 2026, 10:30". */
export function formatWorkshopDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-GB", {
    timeZone: "Europe/London",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "by Sam · 9 Dec 2026, 10:30" for a recorded action; either part may be missing. */
export function actionStamp(by: string | null | undefined, at: string | null | undefined): string {
  const when = formatWorkshopDateTime(at);
  return [by ? `by ${by}` : "", when].filter(Boolean).join(" · ");
}
