import { supabase } from "@/integrations/supabase/client";
import { listVehicles, type Vehicle } from "@/services/vehicleService";
import { listPolicies, type InsurancePolicy } from "@/services/insuranceService";
import { computeNextDue, listFleetIntervalDefaults, type DueItem, type MaintenanceInterval, type MaintenanceLog } from "@/services/vehicleMaintenanceService";
import { addDaysISO, effectiveOdometer, forecastDate, milesDriven, milesPerMonth, odometerAt, vehicleBaseline } from "@/lib/odometer";
import { costPerMile, fleetCostLines, isRepairOutstanding, workRows, type WorkRow } from "@/lib/fleet/repairs";
import { fuelUse, type FuelUseState } from "@/lib/fleet/fuelUse";

const db = supabase as any;

export interface FleetIssue {
  id: string; vehicle_id: string; title: string; description: string | null;
  severity: "low" | "medium" | "high"; status: string; created_at: string;
}
export interface FleetAuditRow {
  id: string; vehicle_id: string | null; table_name: string; record_id: string | null;
  action: string; changes: Record<string, any> | null; actor_id: string | null; created_at: string;
}
export interface FleetVehicleSummary {
  vehicle: Vehicle;
  odometer: number;
  due: DueItem[];
  openIssues: FleetIssue[];
  insuranceEnd: string | null;
  openRepairs: { id: string; title: string; status: string }[];
  lowTyres: { position: string; last_tread_mm: number }[];
  /** Mileage saved on the van when it was bought. */
  purchaseMileage: number;
  /** Current mileage minus mileage at purchase. */
  milesAdded: number | null;
  /** Average miles per month over the last 90 days. */
  milesPerMonth: number | null;
  /** Repairs, servicing and recovery since purchase. */
  costTotal: number;
  costPerMile: number | null;
  /** Miles per gallon over the last 90 days (admins only: fuel records are restricted). */
  mpg: number | null;
  mpgState: FuelUseState | null;
  /** Repairs and services for this van, newest first. */
  work: FleetWorkRow[];
}
export interface FleetWorkRow extends WorkRow {
  registration: string;
  /** Mileage on the day: typed on the record, else worked out from readings and timeslips. */
  mileageOnDay: number | null;
  mileageEstimated: boolean;
  milesSince: number | null;
}

async function pageAll<T>(build: (from: number, to: number) => any): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function loadFleetOverview(): Promise<{ rows: FleetVehicleSummary[]; recent: FleetAuditRow[]; policies: InsurancePolicy[]; work: FleetWorkRow[] }> {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const fuelFrom = addDaysISO(today, -90);
  const [vehicles, policies, logs, intervals, readings, issues, slips, recent, allRepairs, tyres, settings, fleetDefaults, providers, recoveries, fuel, fuelSettings] = await Promise.all([
    listVehicles(),
    listPolicies().catch(() => [] as InsurancePolicy[]),
    pageAll<MaintenanceLog>((a, b) => db.from("vehicle_maintenance_logs").select("*").range(a, b)),
    pageAll<MaintenanceInterval>((a, b) => db.from("vehicle_maintenance_intervals").select("*").range(a, b)),
    pageAll<any>((a, b) => db.from("vehicle_odometer_readings").select("vehicle_id, reading_date, odometer_mi, created_at").range(a, b)),
    pageAll<FleetIssue>((a, b) => db.from("vehicle_issues").select("id, vehicle_id, title, description, severity, status, created_at").not("status", "in", "(resolved,cancelled)").range(a, b)),
    pageAll<any>((a, b) => db.from("timeslips").select("vehicle_id, date, mileage").eq("status", "approved").not("vehicle_id", "is", null).range(a, b)),
    db.from("fleet_audit_log").select("*").order("created_at", { ascending: false }).limit(15).then((r: any) => r.data ?? []),
    pageAll<any>((a, b) => db.from("fleet_repair_jobs").select("*").range(a, b)),
    pageAll<any>((a, b) => db.from("fleet_tyres").select("vehicle_id, position, last_tread_mm").is("removed_date", null).not("last_tread_mm", "is", null).range(a, b)),
    db.from("fleet_settings").select("tread_warn_mm").eq("id", 1).maybeSingle().then((r: any) => r.data),
    listFleetIntervalDefaults().catch(() => []),
    db.from("fleet_repair_providers").select("id, name").then((r: any) => r.data ?? []),
    pageAll<any>((a, b) => db.from("vehicle_issues").select("vehicle_id, title, status, breakdown_at, created_at, recovery_cost").not("recovery_cost", "is", null).range(a, b)).catch(() => []),
    // Fuel records are admin-only; other fleet staff simply get no miles-per-gallon figure.
    pageAll<any>((a, b) => db.from("fuel_transactions").select("vehicle_id, trx_date, quantity_litres").not("vehicle_id", "is", null).gt("trx_date", fuelFrom).range(a, b)).catch(() => []),
    db.from("fuel_analysis_settings").select("expected_mpg_min, expected_mpg_max").limit(1).maybeSingle().then((r: any) => r.data).catch(() => null),
  ]);
  const mpgRange = { min: Number(fuelSettings?.expected_mpg_min ?? 25), max: Number(fuelSettings?.expected_mpg_max ?? 38) };
  const garageName = (id: string) => providers.find((p: any) => p.id === id)?.name ?? null;
  const warnMm = Number(settings?.tread_warn_mm ?? 3);

  const by = <T extends { vehicle_id: string }>(arr: T[], id: string) => arr.filter((x) => x.vehicle_id === id);

  const rows: FleetVehicleSummary[] = vehicles.map((v) => {
    const vSlips = by(slips, v.id), vReadings = by(readings, v.id), vLogs = by(logs, v.id), vRepairs = by(allRepairs, v.id);
    const purchaseMileage = vehicleBaseline(v as any);
    const odo = effectiveOdometer(purchaseMileage, vSlips, vReadings);
    const odometer = Math.round(odo.total);
    const perMonth = milesPerMonth(vSlips, today, (v as any).purchase_date);
    const due = computeNextDue(vLogs, by(intervals, v.id), { baselineMileage: odo.base, timeslipMileage: odo.sinceMiles, fleetDefaults,
      mileageAt: (d) => odometerAt(purchaseMileage, vSlips, vReadings, d) })
      .map((d) => ({ ...d, forecastDate: d.neverDone ? null : forecastDate(d.remainingMiles, perMonth, today) }));
    const current = policies.filter((p) => p.vehicle_id === v.id && p.start_date <= today).sort((a, b) => b.end_date.localeCompare(a.end_date))[0];
    const milesAdded = purchaseMileage > 0 ? odometer - purchaseMileage : null;
    const costLines = fleetCostLines(vRepairs, vLogs as any, by(recoveries, v.id));
    const vFuel = by(fuel, v.id);
    const use = fuelUse(milesDriven(vSlips, fuelFrom, today), vFuel.reduce((s: number, f: any) => s + Number(f.quantity_litres || 0), 0), vFuel.length, mpgRange);
    const work: FleetWorkRow[] = workRows(vRepairs, vLogs as any, garageName).map((w) => {
      const past = w.date <= today;
      const mileageOnDay = w.odometer_mi ?? (past ? odometerAt(purchaseMileage, vSlips, vReadings, w.date) : null);
      return { ...w, registration: v.registration, mileageOnDay, mileageEstimated: w.odometer_mi == null && mileageOnDay != null,
        milesSince: past && mileageOnDay != null ? Math.max(0, odometer - mileageOnDay) : null };
    });
    return { vehicle: v, odometer, due, openIssues: by(issues, v.id), insuranceEnd: current?.end_date ?? null,
      openRepairs: vRepairs.filter((j: any) => isRepairOutstanding(j.status)).map((j: any) => ({ id: j.id, title: j.title, status: j.status })),
      lowTyres: by(tyres, v.id).filter((t: any) => Number(t.last_tread_mm) <= warnMm),
      purchaseMileage, milesAdded, milesPerMonth: perMonth,
      costTotal: costLines.reduce((a, l) => a + l.cost, 0), costPerMile: costPerMile(costLines, milesAdded),
      mpg: use?.mpg ?? null, mpgState: use?.state ?? null, work };
  });
  const work = rows.flatMap((r) => r.work).sort((a, b) => b.date.localeCompare(a.date));
  return { rows, recent, policies, work };
}

export async function loadVehicleAudit(vehicleId: string): Promise<FleetAuditRow[]> {
  const { data, error } = await db.from("fleet_audit_log").select("*").eq("vehicle_id", vehicleId).order("created_at", { ascending: false }).limit(200);
  if (error) throw error;
  return data ?? [];
}

export const AUDIT_TABLE_LABEL: Record<string, string> = {
  vehicles: "Vehicle",
  vehicle_issues: "Issue",
  vehicle_odometer_readings: "Mileage",
  vehicle_maintenance_logs: "Service",
  vehicle_maintenance_intervals: "Service schedule",
  fleet_inspections: "Inspection",
  fleet_inspection_results: "Inspection check",
  fleet_inspection_templates: "Checklist",
  fleet_inspection_template_items: "Checklist item",
  fleet_repair_jobs: "Repair job",
  fleet_repair_providers: "Garage",
  fleet_tyres: "Tyre",
};

export function describeAudit(r: FleetAuditRow): string {
  const what = AUDIT_TABLE_LABEL[r.table_name] ?? r.table_name;
  const c = r.changes ?? {};
  if (r.action === "status_changed") return `Status changed from ${c.status?.from ?? "—"} to ${c.status?.to ?? "—"}`;
  if (r.table_name === "vehicle_issues" && r.action === "insert") return `Issue raised: ${c.title ?? ""}`;
  if (r.table_name === "vehicle_issues" && c.status) return `Issue ${c.status.to === "resolved" ? "resolved" : "reopened"}`;
  if (r.table_name === "vehicle_odometer_readings" && r.action === "insert") return `Mileage recorded: ${Number(c.odometer_mi ?? 0).toLocaleString("en-GB")} mi`;
  if (r.action === "insert") return `${what} added`;
  if (r.action === "delete") return `${what} deleted`;
  return `${what} updated (${Object.keys(c).join(", ")})`;
}
