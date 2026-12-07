// Wording for the "rate your delivery" email. Sent through send-email, so the
// Email Centre switch, subject and intro wording still apply.
import { EMAIL_BRAND, emailUI } from "./emailLayout.ts";

export const RATING_BASE_URL = "https://booking.cyclecourierco.com";
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export const ratingLink = (token: string, rating?: number) =>
  `${RATING_BASE_URL}/rate/${token}${rating ? `?r=${rating}` : ""}`;

export function buildRatingEmail(o: { receiverName?: string | null; bike?: string | null; trackingNumber?: string | null; token: string }) {
  const first = String(o.receiverName || "").trim().split(/\s+/)[0];
  const bike = esc(o.bike?.trim() || "your bike");
  const cell = (n: number) =>
    `<td align="center" style="padding:0 3px;"><a href="${ratingLink(o.token, n)}" aria-label="${n} out of 5" style="display:block;width:44px;height:44px;line-height:44px;border:1px solid ${EMAIL_BRAND.primary};border-radius:4px;background:${EMAIL_BRAND.surface};color:${EMAIL_BRAND.primary};font-family:${EMAIL_BRAND.font};font-size:18px;font-weight:700;text-decoration:none;">${n}</a></td>`;
  const html =
    emailUI.heading("How was your delivery?") +
    emailUI.paragraph(first ? `Hi ${esc(first)},` : "Hello,") +
    emailUI.paragraph(`We delivered ${bike} earlier today. How did we do? Tap a number to rate your delivery — it takes one tap.`) +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 6px;"><tr>${[1, 2, 3, 4, 5].map(cell).join("")}</tr></table>` +
    emailUI.small("1 = poor · 5 = excellent") +
    emailUI.paragraph("Your answer goes straight to our team and helps us look after every bike and customer properly.") +
    (o.trackingNumber ? emailUI.small(`Order reference: ${esc(o.trackingNumber)}`) : "");
  return {
    subject: "How was your delivery? Rate it in one tap",
    html,
    shell: {
      eyebrow: "DELIVERED",
      preheader: "Tell us how your bike delivery went — it takes one tap.",
      footerExtra: `<a href="${ratingLink(o.token)}?optout=1" style="color:inherit;text-decoration:underline;">Stop receiving emails like this</a>`,
    },
  };
}
