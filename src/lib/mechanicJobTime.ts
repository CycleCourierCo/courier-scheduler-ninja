export const MECHANIC_JOB_TIME_START = "2026-12-09";

/** Estimates follow the day work was done, not when a timeslip is viewed. */
export function mechanicJobMinutes(standardMinutes: number, completedAt: string): number {
  const timestamp = new Date(completedAt);
  if (!Number.isFinite(timestamp.getTime())) return standardMinutes;
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(timestamp);
  return day >= MECHANIC_JOB_TIME_START ? standardMinutes * 0.8 : standardMinutes;
}