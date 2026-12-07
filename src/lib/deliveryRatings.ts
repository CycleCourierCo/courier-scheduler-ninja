// Totals for the Delivery Ratings page. The rows come from delivery_ratings_data().

export interface RatingRow {
  order_id: string;
  tracking_number: string | null;
  delivered_at: string;
  driver_name: string | null;
  customer_name: string | null;
  sent: boolean;
  sent_at: string | null;
  skipped_reason: string | null;
  rating: number | null;
  rated_at: string | null;
  comment: string | null;
}

export interface DriverRating {
  driver: string;
  asked: number;
  rated: number;
  average: number | null;
  low: number;
}

export interface RatingSummary {
  delivered: number;
  asked: number;
  rated: number;
  responseRate: number | null;
  average: number | null;
  low: number;
  /** How many 1s, 2s, 3s, 4s and 5s. */
  distribution: [number, number, number, number, number];
  drivers: DriverRating[];
}

export const NO_DRIVER = "No driver recorded";
/** Ratings of 3 or below count as low (they are the ones sent to the inbox). */
export const isLowRating = (rating: number | null | undefined) => rating != null && rating <= 3;

const avg = (sum: number, n: number) => (n ? Math.round((sum / n) * 100) / 100 : null);

export function summariseRatings(rows: RatingRow[]): RatingSummary {
  const distribution: RatingSummary["distribution"] = [0, 0, 0, 0, 0];
  const byDriver = new Map<string, { asked: number; rated: number; sum: number; low: number }>();
  let asked = 0, rated = 0, sum = 0, low = 0;
  for (const r of rows) {
    if (!r.sent) continue;
    asked++;
    const key = r.driver_name?.trim() || NO_DRIVER;
    const d = byDriver.get(key) ?? { asked: 0, rated: 0, sum: 0, low: 0 };
    d.asked++;
    if (r.rating != null && r.rating >= 1 && r.rating <= 5) {
      rated++; sum += r.rating; distribution[r.rating - 1]++;
      d.rated++; d.sum += r.rating;
      if (isLowRating(r.rating)) { low++; d.low++; }
    }
    byDriver.set(key, d);
  }
  const drivers = [...byDriver.entries()]
    .map(([driver, d]) => ({ driver, asked: d.asked, rated: d.rated, average: avg(d.sum, d.rated), low: d.low }))
    .sort((a, b) => b.rated - a.rated || b.asked - a.asked || a.driver.localeCompare(b.driver));
  return {
    delivered: rows.length, asked, rated,
    responseRate: asked ? Math.round((rated / asked) * 100) : null,
    average: avg(sum, rated), low, distribution, drivers,
  };
}

export const SKIP_REASON: Record<string, string> = {
  test_account: "Test account",
  return_to_seller: "Return to seller",
  open_claim: "Has a damage claim",
  no_contact: "No email or phone",
  opted_out: "Opted out",
  asked_recently: "Asked in the last 30 days",
  too_late: "Not sent in time",
  not_delivered: "No longer delivered",
};
