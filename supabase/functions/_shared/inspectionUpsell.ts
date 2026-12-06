// Rules for the buyer "Inspect and Service" offer on website (Shopify) orders.
// No imports, so Vitest runs exactly the rule the Edge Functions use.

/** Price shown to the buyer, VAT included. */
export const UPSELL_PRICE_GROSS = 89;
/** Net line amount: 74.17 + 20% VAT = 89.00. */
export const UPSELL_PRICE_NET = 74.17;
export const UPSELL_DEPOT_DELAY_MS = 24 * 60 * 60 * 1000;

export type UpsellStage = "booked" | "collected" | "depot";

export interface UpsellOrderFacts {
  shopify_order_id?: string | null;
  status?: string | null;
  needs_inspection?: boolean | null;
  order_collected?: boolean | null;
  order_delivered?: boolean | null;
  loaded_onto_van?: boolean | null;
  scheduled_pickup_date?: string | null;
  is_box_my_bike?: boolean | null;
  is_warehouse_storage?: boolean | null;
  returned_from_order_id?: string | null;
  receiver?: { email?: string | null } | null;
}

export interface UpsellOfferFacts {
  booked_sent_at?: string | null;
  collected_sent_at?: string | null;
  depot_sent_at?: string | null;
  accepted_at?: string | null;
}

const OUT_FOR_DELIVERY = ["driver_to_delivery", "shipped", "delivered_to_ferry", "awaiting_3p_collection", "collected_by_3p", "delivered_by_3p"];

/** Why this order must not get (or accept) the offer; null when it can. */
export function upsellBlockedReason(o: UpsellOrderFacts, offer?: UpsellOfferFacts | null): string | null {
  if (!o.shopify_order_id) return "not_website_order";
  if (offer?.accepted_at) return "accepted";
  if (o.needs_inspection) return "already_included";
  if (o.status === "cancelled" || o.status === "delivered" || o.order_delivered) return "closed";
  if (OUT_FOR_DELIVERY.includes(String(o.status)) || (o.order_collected && o.loaded_onto_van)) return "out_for_delivery";
  if (o.is_box_my_bike || o.is_warehouse_storage || o.returned_from_order_id) return "not_applicable";
  if (!o.receiver?.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(o.receiver.email).trim())) return "no_email";
  return null;
}

/** Which offer email is due now, if any. Each is sent once, in order. */
export function nextUpsellStage(o: UpsellOrderFacts, offer: UpsellOfferFacts | null | undefined, nowMs: number): UpsellStage | null {
  if (upsellBlockedReason(o, offer)) return null;
  if (!o.order_collected) {
    return o.scheduled_pickup_date && !offer?.booked_sent_at ? "booked" : null;
  }
  if (!offer?.collected_sent_at) return "collected";
  if (!offer.depot_sent_at && nowMs - new Date(offer.collected_sent_at).getTime() >= UPSELL_DEPOT_DELAY_MS) return "depot";
  return null;
}

export const normaliseEmail = (e: unknown) => String(e ?? "").trim().toLowerCase();

/** Offer emails only go out between 08:00 and 20:00 UK time. */
export function withinUpsellSendHours(nowMs: number): boolean {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" }).format(new Date(nowMs)));
  return hour >= 8 && hour < 20;
}
