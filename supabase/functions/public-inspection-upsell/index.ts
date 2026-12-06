// Public page behind the buyer's "Inspect and Service" offer link. The link's
// private code is the only credential: it can read the offer, accept it once
// (flags the job, clears delivery dates, raises the invoice) or opt out.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { z } from "npm:zod@3.23.8";
import { emailUI } from "../_shared/emailLayout.ts";
import { upsellBlockedReason, normaliseEmail, UPSELL_PRICE_GROSS } from "../_shared/inspectionUpsell.ts";
import { createUpsellInvoice } from "./invoice.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const Body = z.object({ token: z.string().uuid(), action: z.enum(["read", "accept", "optout"]) });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const ORDER_FIELDS = "id, tracking_number, status, shopify_order_id, needs_inspection, order_collected, order_delivered, loaded_onto_van, scheduled_pickup_date, is_box_my_bike, is_warehouse_storage, returned_from_order_id, receiver, bikes, bike_brand, bike_model";

const bikeName = (o: any) => {
  const first = Array.isArray(o.bikes) && o.bikes[0] ? `${o.bikes[0].brand || ""} ${o.bikes[0].model || ""}`.trim() : "";
  return first || `${o.bike_brand || ""} ${o.bike_model || ""}`.trim() || "";
};

async function tellOffice(subject: string, html: string) {
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  try {
    await fetch(`${url}/functions/v1/send-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, apikey: key },
      body: JSON.stringify({ to: "info@cyclecourierco.com", subject, html, text: "Default email content", cccShell: { eyebrow: "WORKSHOP", legalFooter: false } }),
    });
  } catch { console.error("inspection upsell: office alert failed"); }
}

/** Raise the invoice once; a failed attempt can be retried after ten minutes. */
async function invoiceIfNeeded(db: any, order: any): Promise<boolean> {
  const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data: claim } = await db.from("inspection_upsell_offers")
    .update({ invoice_started_at: new Date().toISOString(), invoice_error: null })
    .eq("order_id", order.id).is("invoice_id", null).not("accepted_at", "is", null)
    .or(`invoice_started_at.is.null,invoice_started_at.lt.${cutoff}`)
    .select("order_id").maybeSingle();
  if (!claim) {
    const { data: cur } = await db.from("inspection_upsell_offers").select("invoice_id").eq("order_id", order.id).maybeSingle();
    return !!cur?.invoice_id;
  }
  try {
    const inv = await createUpsellInvoice(db, {
      email: normaliseEmail(order.receiver?.email),
      name: String(order.receiver?.name || "Customer"),
      trackingNumber: String(order.tracking_number || order.id),
      bike: bikeName(order),
    });
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
    await db.from("inspection_upsell_offers").update({ invoice_id: inv.id, invoice_number: inv.number }).eq("order_id", order.id);
    await db.from("bicycle_inspections").update({
      service_invoice_id: inv.id, service_invoice_number: inv.number,
      service_invoiced_at: new Date().toISOString(), service_price_gbp: UPSELL_PRICE_GROSS,
    }).eq("order_id", order.id);
    // Shows on the order's Invoices list; no transport amount so profit reports ignore it.
    await db.from("order_invoice_links").upsert({
      order_id: order.id, quickbooks_invoice_id: inv.id, quickbooks_invoice_number: inv.number,
      quickbooks_invoice_url: inv.url, invoice_date: date, link_source: "invoice_creation",
      transport_net_amount: 0, updated_at: new Date().toISOString(),
    }, { onConflict: "order_id,quickbooks_invoice_id", ignoreDuplicates: true });
    return true;
  } catch (e) {
    const code = e instanceof Error ? e.message.slice(0, 80) : "unknown";
    console.error("inspection upsell: invoice failed", code);
    await db.from("inspection_upsell_offers").update({ invoice_error: code }).eq("order_id", order.id);
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (Number(req.headers.get("content-length") || 0) > 2048) return json({ error: "Request too large" }, 413);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const { token, action } = parsed.data;

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    const { data: offer } = await db.from("inspection_upsell_offers")
      .select("order_id, accepted_at, invoice_id").eq("token", token).maybeSingle();
    if (!offer) return json({ found: false });
    const { data: order } = await db.from("orders").select(ORDER_FIELDS).eq("id", offer.order_id).maybeSingle();
    if (!order) return json({ found: false });

    const view = (extra: Record<string, unknown> = {}) => ({
      found: true,
      bike: bikeName(order) || null,
      tracking_number: order.tracking_number ?? null,
      price: UPSELL_PRICE_GROSS,
      ...extra,
    });

    if (action === "optout") {
      const { data } = await db.rpc("optout_inspection_upsell", { p_token: token });
      return json(view({ opted_out: !!(data as any)?.ok }));
    }

    if (action === "read") {
      if (offer.accepted_at) return json(view({ state: "accepted", invoiced: !!offer.invoice_id }));
      const reason = upsellBlockedReason(order, offer);
      return json(view(reason ? { state: "unavailable", reason } : { state: "available" }));
    }

    const { data: result, error } = await db.rpc("accept_inspection_upsell", { p_token: token });
    if (error) throw error;
    const r = result as any;
    if (!r?.ok) return json(view({ state: "unavailable", reason: r?.reason || "closed" }));

    const invoiced = await invoiceIfNeeded(db, order);
    if (!r.already) {
      const ref = esc(order.tracking_number || order.id);
      await tellOffice(
        `Buyer added Inspect and Service — ${order.tracking_number || ""}`.trim(),
        emailUI.heading("Buyer added Inspect and Service") +
        emailUI.paragraph(`The buyer for <strong>${ref}</strong>${bikeName(order) ? ` (${esc(bikeName(order))})` : ""} accepted the £${UPSELL_PRICE_GROSS} Inspect and Service offer. The job is now flagged for inspection and service.`) +
        emailUI.paragraph(r.had_delivery_date
          ? "<strong>A delivery date was already set and has been cleared.</strong> Please remove the delivery from any planned route and from Shipday."
          : "No delivery date had been set.") +
        emailUI.paragraph(invoiced
          ? "The invoice has been raised in QuickBooks and emailed to the buyer."
          : "<strong>The invoice could not be raised automatically.</strong> Please raise it from the order page."),
      );
    }
    return json(view({ state: "accepted", invoiced }));
  } catch (_e) {
    console.error("public inspection upsell failed");
    return json({ error: "This request could not be processed" }, 500);
  }
});
