// Loading pay on a driver's timeslip (stored in timeslips.lunch_hours).
// No imports, so Vitest tests the same rule. The database function
// set_driver_loading_attendance uses the same values: change both together.

export const LOADING_HOURS_ON_TIME = 1;

/** On time for loading = 1 hour; late or not marked by a loader = nothing. */
export function loadingHours(onTime: boolean | null | undefined): number {
  return onTime === true ? LOADING_HOURS_ON_TIME : 0;
}
