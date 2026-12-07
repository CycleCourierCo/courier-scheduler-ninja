/**
 * "Awkward dates": a customer's chosen days leave a hole of more than one day
 * we could have come. Days we never run (un-opened Fridays, holidays) are not
 * counted as missed, so Thursday then Saturday is fine.
 * All days are YYYY-MM-DD strings.
 */
export interface DateGap {
  after: string;
  before: string;
  /** Bookable days skipped between the two chosen days. */
  missed: number;
}

export interface DateGapResult {
  worstGap: number;
  gaps: DateGap[];
}

/** A hole is only flagged when it skips more than this many bookable days. */
export const AWKWARD_GAP_ALLOWED = 1;

const DAY_MS = 24 * 60 * 60 * 1000;
const toMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const makeBookableCheck = (holidays: string[], allowedFridays: string[]) => {
  const holidaySet = new Set(holidays);
  const fridaySet = new Set(allowedFridays);
  return (day: string): boolean => {
    if (holidaySet.has(day)) return false;
    const isFriday = new Date(toMs(day)).getUTCDay() === 5;
    return !isFriday || fridaySet.has(day);
  };
};

export const findDateGaps = (
  dates: string[],
  today: string,
  isBookable: (day: string) => boolean,
): DateGapResult => {
  const upcoming = [...new Set(dates)].filter((d) => d >= today).sort();
  const gaps: DateGap[] = [];
  for (let i = 1; i < upcoming.length; i++) {
    let missed = 0;
    for (let ms = toMs(upcoming[i - 1]) + DAY_MS; ms < toMs(upcoming[i]); ms += DAY_MS) {
      if (isBookable(toDay(ms))) missed++;
    }
    if (missed > AWKWARD_GAP_ALLOWED) {
      gaps.push({ after: upcoming[i - 1], before: upcoming[i], missed });
    }
  }
  return { worstGap: gaps.reduce((m, g) => Math.max(m, g.missed), 0), gaps };
};
