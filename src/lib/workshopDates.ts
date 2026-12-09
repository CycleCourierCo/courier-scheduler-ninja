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

/** Elapsed time in plain words: "3 days 4 hrs", "5 hrs 20 mins", "20 mins". */
export function formatWorkshopDuration(
  fromIso: string | null | undefined,
  toIso?: string | null,
  now: Date = new Date(),
): string {
  if (!fromIso) return "";
  const from = new Date(fromIso).getTime();
  const to = toIso ? new Date(toIso).getTime() : now.getTime();
  if (Number.isNaN(from) || Number.isNaN(to)) return "";
  const mins = Math.max(0, Math.floor((to - from) / 60000));
  const days = Math.floor(mins / 1440);
  const hrs = Math.floor((mins % 1440) / 60);
  const rest = mins % 60;
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (days > 0) return hrs > 0 ? `${unit(days, "day")} ${unit(hrs, "hr")}` : unit(days, "day");
  if (hrs > 0) return rest > 0 ? `${unit(hrs, "hr")} ${unit(rest, "min")}` : unit(hrs, "hr");
  return rest > 0 ? unit(rest, "min") : "Under a minute";
}

/**
 * How long a bike has been with the workshop: from collection (or from booking
 * in, for a walk-in) until it was delivered, or until now while we still have it.
 */
export function bikeWorkshopTime(
  order: { workshop_only?: boolean; order_delivered?: boolean | null; status?: string | null; delivery_confirmation_sent_at?: string | null; created_at?: string | null } | null | undefined,
  collectedAt: string | null | undefined,
  now: Date = new Date(),
): { since: string; label: string } | null {
  if (!order) return null;
  const since = order.workshop_only ? order.created_at : collectedAt;
  if (!since) return null;
  const left = order.order_delivered === true || order.status === "delivered";
  if (left) {
    if (!order.delivery_confirmation_sent_at) return null;
    const took = formatWorkshopDuration(since, order.delivery_confirmation_sent_at, now);
    return took ? { since, label: `With us for ${took}` } : null;
  }
  const took = formatWorkshopDuration(since, null, now);
  return took ? { since, label: `In workshop ${took}` } : null;
}

/**
 * How long a repair has been open: from when it was reported until it was
 * repaired, or until now. Declined repairs are not being worked on, so none.
 */
export function repairWorkshopTime(
  issue: { status?: string | null; created_at?: string | null; resolved_at?: string | null } | null | undefined,
  now: Date = new Date(),
): string {
  if (!issue?.created_at || issue.status === "declined") return "";
  const done = issue.status === "repaired" || issue.status === "resolved";
  if (done) {
    if (!issue.resolved_at) return "";
    const took = formatWorkshopDuration(issue.created_at, issue.resolved_at, now);
    return took ? `Done after ${took}` : "";
  }
  const took = formatWorkshopDuration(issue.created_at, null, now);
  return took ? `In workshop ${took}` : "";
}
