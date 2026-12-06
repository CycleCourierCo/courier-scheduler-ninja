/**
 * Customers cannot offer today as an available day: the earliest is tomorrow,
 * judged in UK time rather than by the device clock. The same rule is enforced
 * when saving, in the set_order_availability database function.
 */
export const londonTodayKey = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(now);

/** Calendar days are local-midnight Dates; compare by their calendar day. */
export const calendarDayKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export const isTodayOrEarlier = (date: Date, now: Date = new Date()): boolean =>
  calendarDayKey(date) <= londonTodayKey(now);

/** First day a customer may pick, as a local-midnight Date for the calendar. */
export const earliestCustomerDay = (now: Date = new Date()): Date => {
  const [y, m, d] = londonTodayKey(now).split("-").map(Number);
  return new Date(y, m - 1, d + 1);
};
