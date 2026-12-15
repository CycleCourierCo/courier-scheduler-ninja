// Tells the office and the previous holder when a driver reports new damage on a bike they are taking over.
// Called by the driver's phone after van_handover_damage has saved the report; sends once per report.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { z } from "https://esm.sh/zod@3.23.8";
import { corsHeaders } from "../_shared/cors.ts";
import { identifyCaller } from "../_shared/staffAuth.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const Body = z.union([z.object({ mark_id: z.string().uuid() }), z.object({ missing_item_id: z.string().uuid() })]);
const hm = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });

/** A bike on the loading list the driver can't find in the yard. */
async function sendMissing(admin: any, item: any) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return;
  const [{ data: order }, { data: driver }, { data: sa }] = await Promise.all([
    admin.from("orders").select("tracking_number, bike_brand, bike_model").eq("id", item.order_id).maybeSingle(),
    admin.from("profiles").select("name").eq("id", item.missing_reported_by).maybeSingle(),
    admin.from("saved_route_assignments").select("registration, saved_routes(name)").eq("id", item.saved_route_assignment_id).maybeSingle(),
  ]);
  const bike = [order?.bike_brand, order?.bike_model].filter(Boolean).join(" ") || "Bike";
  const where = item.source === "other_driver" ? `Handover from ${item.from_holder_name || "another driver"}` : item.bay_label ? `Depot bay ${item.bay_label}` : "Depot, no bay saved";
  const html = `<p><strong>${esc(driver?.name || "A driver")}</strong> can't find a bike on the loading list (reported ${hm(item.missing_reported_at)}).</p>
<p>Booking: <strong>${esc(order?.tracking_number || "")}</strong> · ${esc(bike)}<br>
Route: <strong>${esc(sa?.saved_routes?.name || "")}</strong>${sa?.registration ? ` · van ${esc(sa.registration)}` : ""}<br>
Should be at: <strong>${esc(where)}</strong></p>
<p>The van can't be checked or leave until the bike is found and ticked, or taken off the route. Please call the driver.</p>
<p><a href="https://booking.cyclecourierco.com/orders/${item.order_id}">Open the booking</a></p>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      from: "Cycle Courier Co. <noreply@notification.cyclecourierco.com>", reply_to: "Info@cyclecourierco.com",
      to: [OFFICE], subject: `Driver can't find a bike: ${order?.tracking_number || "bike"}`, html,
    }),
  });
  if (!res.ok) {
    console.error("missing bike email failed", res.status);
    await admin.from("van_load_items").update({ missing_notified_at: null }).eq("id", item.id);
  }
}
const OFFICE = "info@cyclecourierco.com";

async function send(admin: any, row: any) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return;
  const { data: order } = await admin.from("orders").select("tracking_number, bike_brand, bike_model").eq("id", row.order_id).maybeSingle();
  let holderEmail: string | null = null;
  if (row.from_holder_id) {
    const { data: holder } = await admin.from("profiles").select("email, is_active").eq("id", row.from_holder_id).maybeSingle();
    if (holder?.is_active !== false && holder?.email) holderEmail = holder.email;
  }
  const marks: Array<{ note?: string }> = Array.isArray(row.marks) ? row.marks : [];
  const bike = [order?.bike_brand, order?.bike_model].filter(Boolean).join(" ") || "Bike";
  const html = `<p><strong>${esc(row.to_holder_name || "A driver")}</strong> reported new damage on a bike before loading it.</p>
<p>Booking: <strong>${esc(order?.tracking_number || "")}</strong> · ${esc(bike)}<br>
Had the bike last: <strong>${esc(row.from_holder_name || "the depot")}</strong></p>
<ol>${marks.map((m) => `<li>${esc(String(m.note ?? ""))}</li>`).join("")}</ol>
<p>The photos are on the booking: <a href="https://booking.cyclecourierco.com/orders/${row.order_id}">open the booking</a>.</p>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      from: "Cycle Courier Co. <noreply@notification.cyclecourierco.com>",
      reply_to: "Info@cyclecourierco.com",
      to: [OFFICE],
      ...(holderEmail ? { cc: [holderEmail] } : {}),
      subject: `New damage reported before loading: ${order?.tracking_number || "bike"}`,
      html,
    }),
  });
  if (!res.ok) {
    console.error("handover damage email failed", res.status);
    // Release the claim so a later call can try again.
    await admin.from("bike_damage_marks").update({ notified_at: null }).eq("id", row.id);
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const caller = await identifyCaller(req);
    if (!caller || caller.kind !== "user" || !caller.userId || !caller.isStaff) return json({ error: "forbidden" }, 403);
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    if ("missing_item_id" in parsed.data) {
      // Claim first: only the driver who reported it can trigger the email, once per report.
      const { data: item } = await admin.from("van_load_items")
        .update({ missing_notified_at: new Date().toISOString() })
        .eq("id", parsed.data.missing_item_id).eq("missing_reported_by", caller.userId).not("missing_reported_at", "is", null).is("missing_notified_at", null)
        .select("id, order_id, saved_route_assignment_id, source, from_holder_name, bay_label, missing_reported_at, missing_reported_by").maybeSingle();
      if (!item) return json({ ok: true, sent: false });
      EdgeRuntime.waitUntil(sendMissing(admin, item));
      return json({ ok: true, sent: true });
    }
    // Claim first: only the driver who made the report can trigger it, and only once.
    const { data: row } = await admin.from("bike_damage_marks")
      .update({ notified_at: new Date().toISOString() })
      .eq("id", parsed.data.mark_id).eq("created_by", caller.userId).is("notified_at", null)
      .select("id, order_id, from_holder_id, from_holder_name, to_holder_name, marks").maybeSingle();
    if (!row) return json({ ok: true, sent: false });
    EdgeRuntime.waitUntil(send(admin, row));
    return json({ ok: true, sent: true });
  } catch (_e) {
    console.error("handover-damage-alert failed");
    return json({ error: "Something went wrong" }, 500);
  }
});
