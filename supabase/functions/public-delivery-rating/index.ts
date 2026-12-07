// Public page behind the "rate your delivery" link. The link's private code is
// the only credential: it can read the request, save a 1–5 rating, add one
// comment to a low rating, or opt out of emails like this.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { z } from "npm:zod@3.23.8";
import { emailUI } from "../_shared/emailLayout.ts";
import { ingestInboundEmail } from "../_shared/cs-inbound.ts";
import { mirrorWhatsAppOutbound } from "../_shared/csMirror.ts";
import { ratingContact, ratingLinkExpired, ratingRoute, REVIEW_LINKS } from "../_shared/deliveryRating.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const Body = z.object({
  token: z.string().uuid(),
  action: z.enum(["read", "rate", "comment", "optout"]),
  rating: z.number().int().min(1).max(5).optional(),
  comment: z.string().trim().min(1).max(2000).optional(),
});
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

const bikeName = (o: any) => {
  const first = Array.isArray(o.bikes) && o.bikes[0] ? `${o.bikes[0].brand || ""} ${o.bikes[0].model || ""}`.trim() : "";
  return first || `${o.bike_brand || ""} ${o.bike_model || ""}`.trim() || "";
};

async function sha256Hex(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function tellOffice(subject: string, html: string) {
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  try {
    await fetch(`${url}/functions/v1/send-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, apikey: key },
      body: JSON.stringify({ to: "info@cyclecourierco.com", subject, html, text: "Default email content", cccShell: { eyebrow: "CUSTOMER SERVICE", legalFooter: false } }),
    });
  } catch { console.error("delivery rating: office alert failed"); }
}

/** Puts a low rating (or its comment) in the Customer Service Inbox as a message from the customer. */
async function toInbox(db: any, order: any, text: string) {
  const c = ratingContact(order);
  const name = String(order.receiver?.name || "Customer").replace(/[<>"]/g, "");
  const subject = `Delivery rating — ${order.tracking_number || ""}`.trim();
  try {
    if (c.email) {
      const conversationId = await ingestInboundEmail(db, { from: `"${name}" <${c.email}>`, subject, text });
      await db.from("cs_conversations").update({ linked_order_id: order.id }).eq("id", conversationId).is("linked_order_id", null);
    } else if (c.phone) {
      // No email on the job: log it on their WhatsApp thread and reopen it for staff.
      await mirrorWhatsAppOutbound(db, { phone: c.phone, text: `[Delivery rating from customer] ${text}`, ok: true, orderId: order.id, name });
      const { data: contact } = await db.from("cs_contacts").select("id").eq("channel", "whatsapp").in("handle", [c.phone, `+${c.phone}`]).limit(1).maybeSingle();
      if (contact?.id) await db.from("cs_conversations").update({ status: "open", unread_count: 1 }).eq("contact_id", contact.id).eq("channel", "whatsapp").neq("status", "closed");
    }
  } catch { console.error("delivery rating: inbox handoff failed"); }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (Number(req.headers.get("content-length") || 0) > 8192) return json({ error: "Request too large" }, 413);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const { token, action, rating, comment } = parsed.data;

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    const { data: row } = await db.from("delivery_ratings")
      .select("order_id, claimed_at, driver_name, rating, commented_at, escalated_at").eq("token", token).maybeSingle();
    if (!row?.claimed_at) return json({ found: false });
    const { data: order } = await db.from("orders")
      .select("id, tracking_number, receiver, bikes, bike_brand, bike_model, delivery_driver_name").eq("id", row.order_id).maybeSingle();
    if (!order) return json({ found: false });

    const view = (r: { rating: number | null; commented: boolean }, extra: Record<string, unknown> = {}) => ({
      found: true,
      bike: bikeName(order) || null,
      tracking_number: order.tracking_number ?? null,
      rating: r.rating,
      route: r.rating ? ratingRoute(r.rating) : null,
      commented: r.commented,
      links: REVIEW_LINKS,
      ...extra,
    });
    const current = { rating: row.rating as number | null, commented: !!row.commented_at };

    if (action === "optout") {
      const email = ratingContact(order).email;
      if (!email) return json(view(current, { opted_out: false }));
      const { error } = await db.from("marketing_email_optouts")
        .upsert({ email_hash: await sha256Hex(email), source: "delivery_rating" }, { onConflict: "email_hash", ignoreDuplicates: true });
      return json(view(current, { opted_out: !error }));
    }
    if (action === "read") return json(view(current));
    if (ratingLinkExpired(new Date(row.claimed_at).getTime(), Date.now())) return json(view(current, { expired: true }));

    const driver = String(order.delivery_driver_name || row.driver_name || "").trim();

    if (action === "rate") {
      if (!rating) return json({ error: { rating: ["Choose a rating from 1 to 5"] } }, 400);
      const { error } = await db.from("delivery_ratings").update({ rating, rated_at: new Date().toISOString() }).eq("token", token);
      if (error) throw error;
      if (ratingRoute(rating) === "inbox") {
        // Raise it with the team once, however many times the page is tapped.
        const { data: first } = await db.from("delivery_ratings")
          .update({ escalated_at: new Date().toISOString() }).eq("token", token).is("escalated_at", null)
          .select("order_id").maybeSingle();
        if (first) {
          await toInbox(db, order, `I rated my delivery ${rating} out of 5.\n\nJob: ${order.tracking_number || ""}${driver ? `\nDelivered by: ${driver}` : ""}`);
          await tellOffice(
            `Low delivery rating: ${rating}/5 — ${order.tracking_number || ""}`,
            emailUI.heading(`A customer rated their delivery ${rating} out of 5`) +
              emailUI.detailPanel([
                { label: "Job", value: esc(order.tracking_number || ""), mono: true },
                { label: "Customer", value: esc(order.receiver?.name || "Customer") },
                ...(driver ? [{ label: "Delivered by", value: esc(driver) }] : []),
              ]) +
              emailUI.paragraph("It is in the Customer Service Inbox. If they add a comment it will appear on the same ticket.") +
              emailUI.button("https://booking.cyclecourierco.com/inbox", "Open the inbox"),
          );
        }
      }
      return json(view({ rating, commented: current.commented }));
    }

    // comment
    if (!comment) return json({ error: { comment: ["Write a comment first"] } }, 400);
    if (!row.rating) return json({ error: { rating: ["Choose a rating first"] } }, 400);
    // One comment per request, so the link can't be used to flood the inbox.
    const { data: saved } = await db.from("delivery_ratings")
      .update({ comment, commented_at: new Date().toISOString() }).eq("token", token).is("commented_at", null)
      .select("order_id").maybeSingle();
    if (saved && ratingRoute(row.rating) === "inbox") {
      await toInbox(db, order, `${comment}\n\n(Comment on my ${row.rating} out of 5 delivery rating — job ${order.tracking_number || ""})`);
    }
    return json(view({ rating: row.rating, commented: true }));
  } catch (_e) {
    console.error("public delivery rating failed");
    return json({ error: "Something went wrong" }, 500);
  }
});
