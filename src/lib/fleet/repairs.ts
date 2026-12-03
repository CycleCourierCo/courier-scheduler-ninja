import { formatServiceLabel } from "@/constants/vehicleMaintenance";

export const REPAIR_STATUSES = [
  { value: "requested", label: "1. Requested" },
  { value: "quote_requested", label: "2. Quote requested" },
  { value: "quoted", label: "3. Quoted" },
  { value: "approved", label: "4. Approved" },
  { value: "booked", label: "5. Booked in" },
  { value: "in_progress", label: "6. In progress" },
  { value: "completed", label: "7. Work completed" },
  { value: "invoiced", label: "8. Invoiced" },
  { value: "verified", label: "9. Verified" },
  { value: "closed", label: "10. Closed" },
  { value: "cancelled", label: "Cancelled" },
] as const;
export type RepairStatus = (typeof REPAIR_STATUSES)[number]["value"];
export const repairStatusLabel = (s: string) => REPAIR_STATUSES.find((x) => x.value === s)?.label.replace(/^\d+\.\s/, "") ?? s;
export const isRepairOutstanding = (s: string) => !["verified", "closed", "cancelled"].includes(s);
export const isAwaitingVerification = (s: string) => s === "completed" || s === "invoiced";

export function repairVerifyError(j: { status: string; verified_by_name?: string | null }): string | null {
  if ((j.status === "verified" || j.status === "closed") && !j.verified_by_name?.trim()) return "Enter who verified the repair first.";
  return null;
}

/** Best known cost of a repair: final, else labour+parts+VAT, else quote. */
export function repairCost(j: { final_cost?: number | null; labour_cost?: number | null; parts_cost?: number | null; vat?: number | null; quoted_cost?: number | null }): number {
  if (j.final_cost != null) return Number(j.final_cost);
  const parts = [j.labour_cost, j.parts_cost, j.vat].filter((x) => x != null);
  if (parts.length) return parts.reduce((a, b) => a + Number(b), 0);
  return Number(j.quoted_cost ?? 0);
}

export interface CostLine { date: string; kind: "Repair" | "Service" | "Recovery"; description: string; cost: number }

/**
 * Cost summary from repair jobs and service history. A service record created from
 * a repair job (repair_job_id set) is skipped so the same work is never counted twice.
 * Cancelled repairs cost nothing.
 */
export function fleetCostLines(
  repairs: { id: string; title: string; status: string; created_at: string; completed_at?: string | null; final_cost?: number | null; labour_cost?: number | null; parts_cost?: number | null; vat?: number | null; quoted_cost?: number | null }[],
  services: { service_date: string; service_type: string; custom_name?: string | null; cost: number | null; repair_job_id?: string | null }[],
  breakdowns: { title: string; status: string; breakdown_at?: string | null; created_at: string; recovery_cost?: number | null }[] = [],
): CostLine[] {
  const lines: CostLine[] = [];
  // Recovery/tow cost of a breakdown is separate from the repair job that fixes it.
  for (const b of breakdowns) {
    if (b.status === "cancelled" || !b.recovery_cost) continue;
    lines.push({ date: (b.breakdown_at ?? b.created_at).slice(0, 10), kind: "Recovery", description: b.title, cost: Number(b.recovery_cost) });
  }
  for (const r of repairs) {
    if (r.status === "cancelled") continue;
    const c = repairCost(r);
    if (c) lines.push({ date: (r.completed_at ?? r.created_at).slice(0, 10), kind: "Repair", description: r.title, cost: c });
  }
  for (const s of services) {
    if (s.repair_job_id) continue;
    if (s.cost) lines.push({ date: s.service_date, kind: "Service", description: s.custom_name || s.service_type.replace(/_/g, " "), cost: Number(s.cost) });
  }
  return lines.sort((a, b) => b.date.localeCompare(a.date));
}

/** Repairs, servicing and recovery cost divided by the miles driven with us. */
export function costPerMile(lines: { cost: number }[], milesAdded: number | null | undefined): number | null {
  if (!milesAdded || milesAdded <= 0) return null;
  return lines.reduce((a, l) => a + l.cost, 0) / milesAdded;
}

export interface WorkRow {
  key: string; kind: "Repair" | "Service"; vehicle_id: string; date: string; title: string;
  odometer_mi: number | null; garage: string | null; cost: number; status: string; open: boolean; repairId: string | null;
}

/**
 * One list of repair jobs and services, newest first. A service created by finishing
 * a repair job (repair_job_id set) is left out so the work shows once, under the repair.
 */
export function workRows(
  repairs: { id: string; vehicle_id: string; title: string; status: string; created_at: string; completed_at?: string | null; booked_for?: string | null; odometer_mi?: number | null; provider_id?: string | null; final_cost?: number | null; labour_cost?: number | null; parts_cost?: number | null; vat?: number | null; quoted_cost?: number | null }[],
  services: { id: string; vehicle_id: string; service_date: string; service_type: string; position?: string | null; custom_name?: string | null; odometer_mi?: number | null; vendor?: string | null; cost: number | null; repair_job_id?: string | null }[],
  garageName: (providerId: string) => string | null = () => null,
): WorkRow[] {
  const rows: WorkRow[] = [];
  for (const r of repairs) {
    rows.push({ key: `r-${r.id}`, kind: "Repair", vehicle_id: r.vehicle_id, date: (r.completed_at ?? r.booked_for ?? r.created_at).slice(0, 10), title: r.title,
      odometer_mi: r.odometer_mi ?? null, garage: r.provider_id ? garageName(r.provider_id) : null,
      cost: r.status === "cancelled" ? 0 : repairCost(r), status: repairStatusLabel(r.status), open: isRepairOutstanding(r.status), repairId: r.id });
  }
  for (const s of services) {
    if (s.repair_job_id) continue;
    rows.push({ key: `s-${s.id}`, kind: "Service", vehicle_id: s.vehicle_id, date: s.service_date, title: formatServiceLabel(s.service_type as never, s.position as never, s.custom_name),
      odometer_mi: s.odometer_mi ?? null, garage: s.vendor ?? null, cost: Number(s.cost ?? 0), status: "Done", open: false, repairId: null });
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

export function toCsv(lines: CostLine[], reg: string): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  return ["Registration,Date,Type,Description,Cost (GBP)", ...lines.map((l) => [esc(reg), l.date, l.kind, esc(l.description), l.cost.toFixed(2)].join(","))].join("\n");
}

export const TYRE_POSITIONS = [
  { value: "front_left", label: "Front left" },
  { value: "front_right", label: "Front right" },
  { value: "rear_left", label: "Rear left" },
  { value: "rear_right", label: "Rear right" },
  { value: "spare", label: "Spare" },
] as const;
