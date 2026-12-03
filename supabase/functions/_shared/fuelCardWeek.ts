// Fuel card pricing weeks. No imports, so the browser, the reminder function and Vitest share one rule.
// Dates are YYYY-MM-DD strings (Europe/London calendar days); days of week are 0 = Sunday … 6 = Saturday.

export interface WeekRange { start: string; end: string }
export interface CardWeekDays { week_start_dow: number; week_end_dow: number }
export interface WeekPriceRow { card_id: string; week_start: string; price_per_litre: number }

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const toMs = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
export const addDays = (date: string, n: number) => new Date(toMs(date) + n * 86400000).toISOString().slice(0, 10);
export const dowOf = (date: string) => new Date(toMs(date)).getUTCDay();
export const daysBetween = (from: string, to: string) => Math.round((toMs(to) - toMs(from)) / 86400000);
export const londonToday = (now: Date = new Date()) => now.toLocaleDateString("en-CA", { timeZone: "Europe/London" });

/** Days the pricing week covers: Saturday→Friday is 7, Monday→Friday is 5. */
export const weekLength = (c: CardWeekDays) => ((c.week_end_dow - c.week_start_dow + 7) % 7) + 1;

/** The week whose start day is the most recent one on or before today. On gap days (e.g. the weekend of a Mon–Fri card) this is still that week, so its price carries on. */
export function currentWeek(today: string, c: CardWeekDays): WeekRange {
  const start = addDays(today, -((dowOf(today) - c.week_start_dow + 7) % 7));
  return { start, end: addDays(start, weekLength(c) - 1) };
}

export function nextWeek(today: string, c: CardWeekDays): WeekRange {
  const w = currentWeek(today, c);
  return { start: addDays(w.start, 7), end: addDays(w.end, 7) };
}

/** Price entered for the week starting weekStart. Tolerates a changed start day: any entry starting within that 7-day cycle counts; asOf hides entries that have not started yet. */
export function priceForWeek<T extends WeekPriceRow>(rows: T[], cardId: string, weekStart: string, asOf?: string): T | null {
  const last = addDays(weekStart, 6);
  let best: T | null = null;
  for (const r of rows) {
    if (r.card_id !== cardId || r.week_start < weekStart || r.week_start > last) continue;
    if (asOf && r.week_start > asOf) continue;
    if (!best || r.week_start > best.week_start) best = r;
  }
  return best;
}

/** Weeks a price is expected for today: always the current week, plus next week once the reminder day has come round since the current week started. */
export function dueWeeks(today: string, c: CardWeekDays, reminderDow: number): WeekRange[] {
  const cur = currentWeek(today, c);
  const sinceStart = daysBetween(cur.start, today);
  const sinceReminder = (dowOf(today) - reminderDow + 7) % 7;
  return sinceReminder < sinceStart ? [cur, nextWeek(today, c)] : [cur];
}

/** Due weeks that still have no price. */
export function missingWeeks(today: string, card: CardWeekDays & { id: string }, rows: WeekPriceRow[], reminderDow: number): WeekRange[] {
  const cur = currentWeek(today, card);
  return dueWeeks(today, card, reminderDow).filter((w) =>
    !priceForWeek(rows, card.id, w.start, w.start === cur.start ? today : undefined));
}

export const formatDay = (date: string) => {
  const d = new Date(toMs(date));
  return `${DAY_NAMES[d.getUTCDay()].slice(0, 3)} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
export const formatWeek = (w: WeekRange) => `${formatDay(w.start)} – ${formatDay(w.end)}`;
