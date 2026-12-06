// Wording for the three buyer "Inspect and Service" offer emails. Sent through
// send-email, so Email Centre switches, subjects and intro wording still apply.
import { emailUI } from "./emailLayout.ts";
import { UPSELL_PRICE_GROSS, type UpsellStage } from "./inspectionUpsell.ts";

export const UPSELL_BASE_URL = "https://booking.cyclecourierco.com";
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

const COPY: Record<UpsellStage, { subject: string; heading: string; intro: string; preheader: string }> = {
  booked: {
    subject: "Give your bike a full check before it arrives",
    heading: "Add an Inspect and Service before delivery",
    intro: "The collection of {bike} is now booked. Before it reaches you, our workshop can give it a full safety inspection and service at our depot.",
    preheader: "Have our technicians inspect and service your bike between collection and delivery.",
  },
  collected: {
    subject: "Your bike is on its way to our depot — add an Inspect and Service",
    heading: "Your bike has been collected",
    intro: "{bike} is safely with us and heading to our depot. While it's there, our workshop can give it a full safety inspection and service before it's delivered to you.",
    preheader: "There's still time to have your bike inspected and serviced before delivery.",
  },
  depot: {
    subject: `Last chance to add an Inspect and Service (£${UPSELL_PRICE_GROSS})`,
    heading: "Last chance before your bike goes out for delivery",
    intro: "{bike} is with us and will soon be scheduled for delivery. This is the last chance to have our workshop inspect and service it first.",
    preheader: "Add an Inspect and Service before your bike is loaded for delivery.",
  },
};

export function buildUpsellEmail(stage: UpsellStage, o: { receiverName?: string | null; bike?: string | null; trackingNumber?: string | null; token: string }) {
  const c = COPY[stage];
  const bike = esc(o.bike?.trim() || "Your bike");
  const link = `${UPSELL_BASE_URL}/inspection-offer/${o.token}`;
  const first = String(o.receiverName || "").trim().split(/\s+/)[0];
  const html =
    emailUI.heading(c.heading) +
    emailUI.paragraph(first ? `Hi ${esc(first)},` : "Hello,") +
    emailUI.paragraph(c.intro.replace("{bike}", bike)) +
    emailUI.panel(
      `<strong>Inspect and Service — £${UPSELL_PRICE_GROSS} including VAT</strong>` +
      `<ul style="margin:10px 0 0;padding-left:20px;">` +
      `<li>Full safety inspection and service at our depot, between collection and delivery</li>` +
      `<li>Checked by trained technicians, with adjustments made so it arrives ready to ride</li>` +
      `<li>Replacement parts or upgrades sourced and fitted if needed — we'll always ask you first</li>` +
      `<li>Peace of mind for a bike you've bought online</li>` +
      `</ul>`,
    ) +
    emailUI.button(link, `Add Inspect and Service — £${UPSELL_PRICE_GROSS}`) +
    emailUI.paragraph("Confirm with one tap and we'll email you an invoice to pay online. If a delivery date has already been arranged, we'll set a new one with you once the workshop has finished.") +
    (o.trackingNumber ? emailUI.small(`Order reference: ${esc(o.trackingNumber)}`) : "") +
    emailUI.small("No action is needed if you'd rather not — your delivery will go ahead as normal.");
  return {
    subject: c.subject,
    html,
    shell: {
      eyebrow: "WORKSHOP",
      preheader: c.preheader,
      footerExtra: `<a href="${link}?optout=1" style="color:inherit;text-decoration:underline;">Stop receiving offers like this</a>`,
    },
  };
}
