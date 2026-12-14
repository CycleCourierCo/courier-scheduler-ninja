// Rule: a bike booked with an inspection isn't offered delivery dates until the
// workshop has finished with it (every inspection repaired or released as it is).
// No inspection record yet counts as not finished. No imports, so Vitest runs
// exactly the rule the Edge Functions use.
export function workshopPending(needsInspection: unknown, inspectionStatuses: (string | null | undefined)[]): boolean {
  if (needsInspection !== true) return false;
  return inspectionStatuses.length === 0 ||
    !inspectionStatuses.every((s) => s === "repaired" || s === "ship_as_is");
}
