// Hourly check: sends website (Shopify) buyers whichever "Inspect and Service"
// offer email is due — collection booked, bike collected, one day later.
// Called by the scheduler, other functions or an admin (dry run / test send).
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { z } from "npm:zod@3.23.8";
import { identifyCaller } from "../_shared/staffAuth.ts";
import { nextUpsellStage, normaliseEmail, withinUpsellSendHours, type UpsellStage } from "../_shared/inspectionUpsell.ts";
import { buildUpsellEmail } from "../_shared/inspectionUpsellEmail.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const Body = z.object({
  dry_run: z.boolean().optional(),
  /** Admin preview: send one sample of this stage to the office inbox only. */
  test_stage: z.enum(["booked", "collected", "depot"]).optional(),
});

const MAX_SENDS_PER_RUN = 100;
const OFFICE = "info@cyclecourierco.com";
const SENT_COLUMN: Record<UpsellStage, string> = { booked: "booked_sent_at", collected: "collected_sent_at", depot: "depot_sent_at" };

async function sha256Hex(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const bikeName = (o: any) => {
  const first = Array.isArray(o.bikes) && o.bikes[0] ? `${o.bikes[0].brand || ""} ${o.bikes[0].model || ""}`.trim() : "";
  return first || `${o.bike_brand || ""} ${o.bike_model || ""}`.trim() || "";
};

async function send(payload: Record<string, unknown>): Promise<"sent" | "skipped" | "failed"> {
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  try {
    const res = await fetch(`${url}/functions/v1/send-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, apikey: key },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.error) return "failed";
    return data?.skipped ? "skipped" : "sent";
  } catch {
    return "failed";
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const caller = await identifyCaller(req);
  if (!caller || !(caller.kind === "cron" || caller.kind === "service" || caller.roles.includes("admin"))) {
    return json({ error: "Unauthorized" }, 401);
  }
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const { dry_run: dryRun, test_stage: testStage } = parsed.data;

  if (testStage) {
    const mail = buildUpsellEmail(testStage, { receiverName: "Sample Buyer", bike: "Specialized Allez", trackingNumber: "CCC000000000000TEST", token: "00000000-0000-0000-0000-000000000000" });
    const result = await send({ to: OFFICE, subject: `[TEST] ${mail.subject}`, html: mail.html, text: "Default email content", cccShell: mail.shell, skipTemplate: true });
    return json({ test: result });
  }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const since = new Date(Date.now() - 120 * 24 * 3600 * 1000).toISOString();
  const { data: orders, error } = await db.from("orders")
    .select("id, tracking_number, status, shopify_order_id, needs_inspection, order_collected, order_delivered, loaded_onto_van, scheduled_pickup_date, is_box_my_bike, is_warehouse_storage, returned_from_order_id, receiver, bikes, bike_brand, bike_model")
    .not("shopify_order_id", "is", null)
    .not("status", "in", "(delivered,cancelled)")
    .gte("created_at", since)
    .order("created_at", { ascending: true })
    .limit(1000);
  if (error) { console.error("inspection upsell: order read failed"); return json({ error: "Could not read orders" }, 500); }

  const candidates = (orders || []).filter((o: any) => !o.needs_inspection && (o.scheduled_pickup_date || o.order_collected));
  const ids = candidates.map((o: any) => o.id);
  const offers = new Map<string, any>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db.from("inspection_upsell_offers").select("*").in("order_id", ids.slice(i, i + 200));
    for (const row of data || []) offers.set(row.order_id, row);
  }

  const now = Date.now();
  const due = candidates
    .map((o: any) => ({ o, stage: nextUpsellStage(o, offers.get(o.id), now) }))
    .filter((d): d is { o: any; stage: UpsellStage } => !!d.stage);

  // Buyers who asked not to receive offers (stored as a hash only).
  const hashOf = new Map<string, string>();
  for (const d of due) hashOf.set(d.o.id, await sha256Hex(normaliseEmail(d.o.receiver?.email)));
  const optedOut = new Set<string>();
  const hashes = [...new Set(hashOf.values())];
  for (let i = 0; i < hashes.length; i += 200) {
    const { data } = await db.from("marketing_email_optouts").select("email_hash").in("email_hash", hashes.slice(i, i + 200));
    for (const r of data || []) optedOut.add(r.email_hash);
  }

  const counts = { due: due.length, sent: 0, skipped: 0, failed: 0, opted_out: 0, by_stage: { booked: 0, collected: 0, depot: 0 } as Record<UpsellStage, number> };
  if (dryRun) {
    for (const d of due) {
      if (optedOut.has(hashOf.get(d.o.id)!)) counts.opted_out++; else counts.by_stage[d.stage]++;
    }
    return json({ dry_run: true, ...counts });
  }
  if (!withinUpsellSendHours(now)) return json({ ...counts, waiting_for_send_hours: true });

  for (const { o, stage } of due) {
    if (counts.sent >= MAX_SENDS_PER_RUN) break;
    const col = SENT_COLUMN[stage];
    await db.from("inspection_upsell_offers").upsert({ order_id: o.id }, { onConflict: "order_id", ignoreDuplicates: true });
    // Claim first so two runs can never send the same email twice.
    const { data: claimed } = await db.from("inspection_upsell_offers")
      .update({ [col]: new Date().toISOString() })
      .eq("order_id", o.id).is(col, null).is("accepted_at", null)
      .select("token").maybeSingle();
    if (!claimed) continue;
    if (optedOut.has(hashOf.get(o.id)!)) { counts.opted_out++; continue; }

    const mail = buildUpsellEmail(stage, { receiverName: o.receiver?.name, bike: bikeName(o), trackingNumber: o.tracking_number, token: claimed.token });
    const result = await send({
      to: normaliseEmail(o.receiver.email),
      name: o.receiver?.name || "Customer",
      orderId: o.id,
      emailType: `inspection_upsell_${stage}`,
      subject: mail.subject,
      html: mail.html,
      text: "Default email content", // regenerated from the HTML by the shared sender
      cccShell: mail.shell,
    });
    if (result === "failed") {
      await db.from("inspection_upsell_offers").update({ [col]: null }).eq("order_id", o.id);
      counts.failed++;
    } else {
      counts[result]++;
      if (result === "sent") counts.by_stage[stage]++;
    }
  }
  console.log("inspection upsell run", counts);
  return json(counts);
});
