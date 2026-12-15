// Workshop stage model for the Bicycle Inspections list: which statuses sit in which
// of the five stages, the next step for each status, and the small display rules the
// list, board and phone queue share. Bikes are bucketed by the page (unchanged rules);
// this file only groups and labels those buckets.

export type StatusKey =
  | "awaiting"
  | "collected"
  | "pricing"
  | "issues"
  | "pending-receiver"
  | "awaiting-parts"
  | "awaiting-repair"
  | "inspected-serviced"
  | "repairs-declined"
  | "ready-to-invoice"
  | "invoiced";

/** What the list is showing: one status, the overdue flag, or every match (search / My bench). */
export type ListScope = StatusKey | "overdue" | "all";

export type StageKey = "intake" | "quote" | "workshop" | "done" | "billing";

export const STATUS_LABELS: Record<StatusKey, string> = {
  awaiting: "Awaiting collection",
  collected: "Collected",
  pricing: "Pricing",
  issues: "Issues found",
  "pending-receiver": "Pending receiver",
  "awaiting-parts": "Awaiting parts",
  "awaiting-repair": "Awaiting repair",
  "inspected-serviced": "Inspected & serviced",
  "repairs-declined": "Repairs declined",
  "ready-to-invoice": "Ready to invoice",
  invoiced: "Invoiced",
};

export const STAGES: { key: StageKey; label: string; statuses: StatusKey[] }[] = [
  { key: "intake", label: "Intake", statuses: ["awaiting", "collected"] },
  { key: "quote", label: "Quote", statuses: ["pricing", "issues", "pending-receiver"] },
  { key: "workshop", label: "Workshop", statuses: ["awaiting-parts", "awaiting-repair"] },
  { key: "done", label: "Done", statuses: ["inspected-serviced", "repairs-declined"] },
  { key: "billing", label: "Billing", statuses: ["ready-to-invoice", "invoiced"] },
];

export const STATUS_ORDER: StatusKey[] = STAGES.flatMap((s) => s.statuses);

/** Board columns: every status with work still to do, in stage order. */
export const BOARD_STATUSES: StatusKey[] = STATUS_ORDER.filter((s) => s !== "invoiced" && s !== "repairs-declined");

export const stageOf = (status: StatusKey): StageKey =>
  STAGES.find((s) => s.statuses.includes(status))!.key;

export const isStatusKey = (v: string | null | undefined): v is StatusKey =>
  !!v && (STATUS_ORDER as string[]).includes(v);

export const isListScope = (v: string | null | undefined): v is ListScope =>
  v === "overdue" || v === "all" || isStatusKey(v);

/** Statuses where a count means somebody in the workshop has something to do. */
const ACTION_STATUSES: StatusKey[] = ["collected", "pricing", "issues", "awaiting-parts", "awaiting-repair", "repairs-declined", "ready-to-invoice"];
export const needsAction = (status: StatusKey) => ACTION_STATUSES.includes(status);

/** "start" opens the inspection checklist; "open" opens the bike, where that step is done. */
export interface NextAction { label: string; kind: "start" | "open" }

export function nextAction(status: StatusKey, bike?: { issues?: { status?: string }[] } | null): NextAction {
  switch (status) {
    case "awaiting":
    case "collected":
      return { label: "Start inspection", kind: "start" };
    case "pricing":
      return { label: "Price issues", kind: "open" };
    case "issues":
      return { label: "Send approval request", kind: "open" };
    case "pending-receiver":
      return { label: "Resend approval link", kind: "open" };
    case "awaiting-parts":
      return { label: "Mark parts arrived", kind: "open" };
    case "awaiting-repair": {
      const left = (bike?.issues ?? []).filter((i) => i.status === "approved").length;
      return { label: left === 1 ? "Mark last repair done" : "Mark repaired", kind: "open" };
    }
    case "inspected-serviced":
      return { label: "Open bike", kind: "open" };
    case "ready-to-invoice":
      return { label: "Create invoice", kind: "open" };
    case "repairs-declined":
      return { label: "Offer to receiver", kind: "open" };
    case "invoiced":
      return { label: "View report", kind: "open" };
  }
}

const londonDay = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/** Whole calendar days (UK) since a bike was collected, with the colour the list gives it. */
export function collectedAge(iso: string | null | undefined, now: Date = new Date()): { days: number; label: string; tone: "red" | "amber" | "none" } | null {
  if (!iso) return null;
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return null;
  const days = Math.max(0, Math.round((Date.parse(londonDay(now)) - Date.parse(londonDay(then))) / 86400000));
  return {
    days,
    label: days === 0 ? "Today" : days === 1 ? "1 day" : `${days} days`,
    tone: days >= 4 ? "red" : days >= 2 ? "amber" : "none",
  };
}

export type QuickView = "mine" | "today" | "old";
export const QUICK_VIEW_LABELS: Record<QuickView, string> = {
  mine: "My bench",
  today: "Collected today",
  old: "Older than 3 days",
};
export const isQuickView = (v: string | null | undefined): v is QuickView => v === "mine" || v === "today" || v === "old";

export function matchesQuickView(
  view: QuickView,
  bike: { inspection?: { assigned_mechanic_id?: string | null } | null },
  collectedAt: string | null,
  userId: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (view === "mine") return !!userId && bike.inspection?.assigned_mechanic_id === userId;
  const age = collectedAge(collectedAt, now);
  if (!age) return false;
  return view === "today" ? age.days === 0 : age.days > 3;
}

/**
 * Dragging a card on the board. Statuses move by the workshop's own rules (customer
 * approval, parts, repairs), so a drop only ever runs the real step for that move.
 */
export function boardMove(from: StatusKey, to: StatusKey): { ok: true; action: "start" } | { ok: false; reason: string } {
  if (from === to) return { ok: false, reason: "" };
  const intake = from === "awaiting" || from === "collected";
  if (intake && (to === "pricing" || to === "issues")) return { ok: true, action: "start" };
  if (STATUS_ORDER.indexOf(to) < STATUS_ORDER.indexOf(from)) {
    return { ok: false, reason: "Bikes can't be dragged backwards. Open the bike to change its status." };
  }
  switch (to) {
    case "collected":
      return { ok: false, reason: "A bike shows as collected once the driver records the collection." };
    case "pricing":
    case "issues":
      return { ok: false, reason: "Open the bike to add or price its issues." };
    case "pending-receiver":
      return { ok: false, reason: "A bike waits on the receiver once declined work has been offered to them." };
    case "awaiting-parts":
    case "awaiting-repair":
      return from === "awaiting-parts"
        ? { ok: false, reason: "Mark the parts as arrived on the bike and it moves to Awaiting repair." }
        : { ok: false, reason: "A bike moves on when the customer answers the quote. Open it to send or chase the approval." };
    case "ready-to-invoice":
      return { ok: false, reason: "A bike is ready to invoice once its approved work is finished." };
    default:
      return { ok: false, reason: "A bike is finished when its last approved repair is marked done." };
  }
}

export const initialOf = (name: string | null | undefined) => (name || "").trim().charAt(0).toUpperCase() || "?";

/** Bay label from an order's storage_locations, e.g. "B17" or "A7, A8". */
export function bayLabel(locations: unknown): string | null {
  if (!Array.isArray(locations)) return null;
  const bays = locations
    .filter((l: any) => l && l.bay && !l.takenOutAt)
    .map((l: any) => `${l.bay}${l.position ?? ""}`);
  return bays.length ? bays.join(", ") : null;
}

export const bikeName = (bike: { bike_brand?: string | null; bike_model?: string | null }) =>
  `${bike.bike_brand || ""} ${bike.bike_model || ""}`.trim() || "Bike";

export interface ExportRow {
  bike: string; category: string; bay: string; tracking: string; customer: string;
  status: string; collected: string; mechanic: string;
}

const csvCell = (v: string) => (/[",\n\r]/.test(v) || /^[=+\-@\t]/.test(v) ? `"${(/^[=+\-@\t]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"` : v);

/** Spreadsheet export of the ticked bikes; cells that could run as formulas are neutralised. */
export function inspectionsCsv(rows: ExportRow[]): string {
  const head = ["Bike", "Category", "Bay", "Tracking number", "Customer", "Status", "Collected", "Mechanic"];
  const lines = rows.map((r) => [r.bike, r.category, r.bay, r.tracking, r.customer, r.status, r.collected, r.mechanic].map(csvCell).join(","));
  return [head.join(","), ...lines].join("\r\n");
}

// --- Filter bar <-> URL ---------------------------------------------------------------

interface FilterShape {
  datePreset: string; from?: Date; to?: Date;
  bookedPreset: string; bookedFrom?: Date; bookedTo?: Date;
  customer: string; inspector: string; repairer: string; bikeType: string; billing: string;
}
const FILTER_KEYS: [keyof FilterShape, string, string][] = [
  ["datePreset", "fd", "all"], ["bookedPreset", "fb", "all"], ["customer", "fc", "all"],
  ["inspector", "fi", "all"], ["repairer", "fr", "all"], ["bikeType", "ft", "all"], ["billing", "fbill", "all"],
];
const DATE_KEYS: [keyof FilterShape, string][] = [["from", "fdf"], ["to", "fdt"], ["bookedFrom", "fbf"], ["bookedTo", "fbt"]];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromYmd = (s: string | null) => {
  const m = s && /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
};

export function filtersFromParams<T extends FilterShape>(params: URLSearchParams, empty: T): T {
  const out: any = { ...empty };
  for (const [key, param, fallback] of FILTER_KEYS) out[key] = params.get(param) || fallback;
  for (const [key, param] of DATE_KEYS) out[key] = fromYmd(params.get(param));
  return out;
}

export function filtersToParams<T extends FilterShape>(params: URLSearchParams, filters: T): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const [key, param, fallback] of FILTER_KEYS) {
    const v = String(filters[key] ?? fallback);
    if (v && v !== fallback) next.set(param, v); else next.delete(param);
  }
  for (const [key, param] of DATE_KEYS) {
    const v = filters[key] as Date | undefined;
    if (v instanceof Date && !Number.isNaN(v.getTime())) next.set(param, ymd(v)); else next.delete(param);
  }
  return next;
}
