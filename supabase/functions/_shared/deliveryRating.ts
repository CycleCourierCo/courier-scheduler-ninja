// Rules for the "rate your delivery" request sent after a successful delivery.
// No imports, so Vitest runs exactly the rule the Edge Functions use.

/** The request goes out this long after the job is marked delivered. */
export const RATING_DELAY_MS = 2 * 60 * 60 * 1000;
/** A request that still hasn't gone out after this long is dropped, not sent late. */
export const RATING_STALE_MS = 72 * 60 * 60 * 1000;
/** The same person is asked at most once in this many days (bike shops receive many bikes). */
export const RATING_REPEAT_GAP_DAYS = 30;
/** The rating link stops working this many days after it was sent. */
export const RATING_LINK_DAYS = 60;
/** 4 and 5 are pointed to public review sites; 1 to 3 go to the inbox. */
export const HAPPY_RATING_MIN = 4;

export const REVIEW_LINKS = {
  trustpilot: "https://www.trustpilot.com/review/cyclecourierco.com",
  facebook: "https://www.facebook.com/people/The-Cycle-Courier-Co/61573561676506",
} as const;

export interface RatingOrderFacts {
  status?: string | null;
  returned_from_order_id?: string | null;
  receiver?: { email?: string | null; phone?: string | null; name?: string | null } | null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Who is asked: always the person who received the bike. */
export function ratingContact(o: RatingOrderFacts): { email: string | null; phone: string | null } {
  const email = String(o.receiver?.email ?? "").trim().toLowerCase();
  const digits = String(o.receiver?.phone ?? "").replace(/\D/g, "");
  return { email: EMAIL_RE.test(email) ? email : null, phone: digits.length >= 8 ? digits : null };
}

/** Why this delivery must not get a rating request; null when it can. */
export function ratingBlockedReason(
  o: RatingOrderFacts,
  ctx: { isTestAccount?: boolean; hasClaim?: boolean } = {},
): string | null {
  if (o.status !== "delivered") return "not_delivered";
  if (ctx.isTestAccount) return "test_account";
  if (o.returned_from_order_id) return "return_to_seller";
  if (ctx.hasClaim) return "open_claim";
  const c = ratingContact(o);
  if (!c.email && !c.phone) return "no_contact";
  return null;
}

/** Is the request ready to go, still waiting for its two hours, or too old to send? */
export function ratingTiming(deliveredAtMs: number, nowMs: number): "wait" | "due" | "stale" {
  const age = nowMs - deliveredAtMs;
  if (age < RATING_DELAY_MS) return "wait";
  return age > RATING_STALE_MS ? "stale" : "due";
}

/** Requests only go out between 08:00 and 20:00 UK time. */
export function withinRatingSendHours(nowMs: number): boolean {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" }).format(new Date(nowMs)));
  return hour >= 8 && hour < 20;
}

/** A whole number from 1 to 5, or null. */
export function parseRating(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && /^[1-5]$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

/** Where a rating leads: happy customers to public reviews, unhappy ones to the inbox. */
export const ratingRoute = (rating: number): "public_review" | "inbox" =>
  rating >= HAPPY_RATING_MIN ? "public_review" : "inbox";

export const ratingLinkExpired = (sentAtMs: number, nowMs: number) =>
  nowMs - sentAtMs > RATING_LINK_DAYS * 24 * 60 * 60 * 1000;
