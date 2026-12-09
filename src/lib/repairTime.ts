export interface TimedRepair {
  repair_id?: string | null;
  labour_cost?: number | null;
  status: string;
}

export interface RepairTimeTotal {
  minutes: number;
  unknown: number;
}

export interface RepairTimeBreakdown {
  completed: RepairTimeTotal;
  pending: RepairTimeTotal;
}

export const INSPECTION_MINUTES = 15;
export const SERVICE_MINUTES = 30;
const SERVICE_DONE_STAGES = ["inspected", "repaired", "ship_as_is"];

export interface StandardJob {
  name: "Inspection" | "Service";
  minutes: number;
  done: boolean;
}

/** Every bike carries the same two standard jobs; the stage alone says which are done. */
export function standardJobs(stage: string | null | undefined): StandardJob[] {
  return [
    { name: "Inspection", minutes: INSPECTION_MINUTES, done: !!stage && stage !== "pending" },
    { name: "Service", minutes: SERVICE_MINUTES, done: !!stage && SERVICE_DONE_STAGES.includes(stage) },
  ];
}

function includesRepair(issue: TimedRepair, stage: string): boolean {
  if (stage === "repairs_declined") return issue.status === "declined";
  if (["awaiting_pricing", "issues_found", "pending_receiver_approval"].includes(stage)) return issue.status !== "declined";
  return ["approved", "resolved", "repaired"].includes(issue.status);
}

// Keep fractions until formatting so per-bike and stage sums remain consistent.
export function repairMinutes(issue: TimedRepair, catalogue: ReadonlyMap<string, number>, hourlyRate: number): number | null {
  const standard = issue.repair_id ? catalogue.get(issue.repair_id) : undefined;
  if (standard != null && Number.isFinite(standard) && standard >= 0) return standard * 0.8;
  const cost = Number(issue.labour_cost);
  if (issue.labour_cost != null && Number.isFinite(cost) && cost > 0 && Number.isFinite(hourlyRate) && hourlyRate > 0) {
    return (cost / hourlyRate) * 60 * 0.8;
  }
  return null;
}

export function bikeRepairTime(issues: TimedRepair[], stage: string | undefined, catalogue: ReadonlyMap<string, number>, hourlyRate: number): RepairTimeTotal {
  const standard = INSPECTION_MINUTES + SERVICE_MINUTES;
  if (!stage || stage === "pending") return { minutes: standard, unknown: 0 };
  return issues.reduce<RepairTimeTotal>((total, issue) => {
    if (!includesRepair(issue, stage)) return total;
    const minutes = repairMinutes(issue, catalogue, hourlyRate);
    return { minutes: total.minutes + (minutes ?? 0), unknown: total.unknown + (minutes == null ? 1 : 0) };
  }, { minutes: standard, unknown: 0 });
}

export function stageRepairTimeBreakdown(bikes: { issues?: TimedRepair[]; inspection?: { status?: string } | null }[], catalogue: ReadonlyMap<string, number>, hourlyRate: number): RepairTimeBreakdown {
  const result: RepairTimeBreakdown = { completed: { minutes: 0, unknown: 0 }, pending: { minutes: 0, unknown: 0 } };
  for (const bike of bikes) {
    const stage = bike.inspection?.status;
    // Stage totals count the inspection but not the service; the service stays on the bike's own total.
    for (const job of standardJobs(stage)) {
      if (job.name === "Service") continue;
      (job.done ? result.completed : result.pending).minutes += job.minutes;
    }
    if (!stage || stage === "pending") continue;
    for (const issue of bike.issues ?? []) {
      if (!includesRepair(issue, stage) || issue.status === "declined") continue;
      const bucket = ["resolved", "repaired"].includes(issue.status) ? result.completed : result.pending;
      const minutes = repairMinutes(issue, catalogue, hourlyRate);
      bucket.minutes += minutes ?? 0;
      bucket.unknown += minutes == null ? 1 : 0;
    }
  }
  return result;
}

export function stageRepairTime(bikes: { issues?: TimedRepair[]; inspection?: { status?: string } | null }[], catalogue: ReadonlyMap<string, number>, hourlyRate: number): RepairTimeTotal {
  return bikes.reduce<RepairTimeTotal>((total, bike) => {
    const time = bikeRepairTime(bike.issues ?? [], bike.inspection?.status, catalogue, hourlyRate);
    return { minutes: total.minutes + time.minutes, unknown: total.unknown + time.unknown };
  }, { minutes: 0, unknown: 0 });
}

export function formatRepairMinutes(minutes: number): string {
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const remainder = rounded % 60;
  return hours ? `${hours}h${remainder ? ` ${remainder}m` : ""}` : `${rounded}m`;
}