export interface TimedRepair {
  repair_id?: string | null;
  labour_cost?: number | null;
  status: string;
}

export interface RepairTimeTotal {
  minutes: number;
  unknown: number;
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
  if (!stage || stage === "pending") return { minutes: 15, unknown: 0 };
  const quoted = ["pending", "awaiting_pricing", "issues_found", "pending_receiver_approval"].includes(stage ?? "pending");
  const declined = stage === "repairs_declined";
  return issues.reduce<RepairTimeTotal>((total, issue) => {
    const included = declined ? issue.status === "declined" : quoted ? issue.status !== "declined" : ["approved", "resolved", "repaired"].includes(issue.status);
    if (!included) return total;
    const minutes = repairMinutes(issue, catalogue, hourlyRate);
    return { minutes: total.minutes + (minutes ?? 0), unknown: total.unknown + (minutes == null ? 1 : 0) };
  }, { minutes: 0, unknown: 0 });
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