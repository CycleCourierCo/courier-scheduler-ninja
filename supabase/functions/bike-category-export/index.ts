/**
 * bike-category-export
 *
 * One row per bike (brand, model, category) for checking bikes are categorised
 * correctly.
 *  - weekly:   last complete Mon-Sun week (UK), saved to private storage,
 *              recorded in bike_category_exports and emailed to the office.
 *  - manual:   any date range, optional customer; returns the CSV to the caller.
 *  - download: short-lived link to a saved weekly file.
 *
 * Auth: X-Cron-Secret / service role for the schedule, admin sign-in otherwise.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import { identifyCaller } from "../_shared/staffAuth.ts";
import { applyEmailBrand } from "../_shared/emailLayout.ts";
import { trackedFetch } from "../_shared/integrationLog.ts";
import {
  addDays, categoryCounts, lastCompleteWeekStart, londonDay, londonMidnightUtc,
  orderToRows, rowsToCsv, type ExportRow,
} from "../_shared/bikeCategoryExport.ts";

const BUCKET = "bike-category-exports";
const RECIPIENTS = ["Info@cyclecourierco.com"];
const RETENTION_DAYS = 365;
const MAX_MANUAL_DAYS = 366;

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Body = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("weekly"), week_start: Day.optional(), force: z.boolean().optional() }),
  z.object({ mode: z.literal("manual"), from: Day, to: Day, customer_id: z.string().uuid().nullish() }),
  z.object({ mode: z.literal("download"), id: z.string().uuid() }),
]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

const toBase64 = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

/** Orders created from `from` to `to` inclusive (UK days), as export rows. */
async function buildRows(from: string, to: string, customerId?: string | null) {
  const start = londonMidnightUtc(from).toISOString();
  const end = londonMidnightUtc(addDays(to, 1)).toISOString();
  const orders: any[] = [];
  for (let page = 0; ; page++) {
    let q = admin.from("orders")
      .select("id,tracking_number,created_at,user_id,customer_order_number,bikes,bike_brand,bike_model,bike_type,bike_quantity,use_large_bike_rate,status")
      .gte("created_at", start).lt("created_at", end)
      .order("created_at", { ascending: true }).order("id", { ascending: true })
      .range(page * 1000, page * 1000 + 999);
    if (customerId) q = q.eq("user_id", customerId);
    const { data, error } = await q;
    if (error) throw new Error(`orders query failed: ${error.message}`);
    orders.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }

  const names = new Map<string, string>();
  const ids = [...new Set(orders.map((o) => o.user_id).filter(Boolean))];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await admin.from("profiles").select("id,name,company_name").in("id", ids.slice(i, i + 200));
    if (error) throw new Error(`customers query failed: ${error.message}`);
    for (const p of data ?? []) names.set(p.id, (p.company_name || p.name || "").trim());
  }

  const rows: ExportRow[] = orders.flatMap((o) => orderToRows(o, names.get(o.user_id) ?? ""));
  return { rows, orderCount: orders.length };
}

async function sendWeeklyEmail(weekStart: string, weekEnd: string, rows: ExportRow[], orderCount: number, csv: string) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) throw new Error("RESEND_API_KEY is not configured");
  const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const subject = `Bike category export: ${fmt(weekStart)} to ${fmt(weekEnd)}`;
  const counts = categoryCounts(rows)
    .map(([c, n]) => `<tr><td style="padding:4px 12px 4px 0">${esc(c)}</td><td style="padding:4px 0;text-align:right">${n}</td></tr>`)
    .join("");
  const html = `
    <h2>Weekly bike category export</h2>
    <p>Orders created ${fmt(weekStart)} to ${fmt(weekEnd)}: <strong>${orderCount}</strong> orders, <strong>${rows.length}</strong> bikes. The full list is attached, one row per bike.</p>
    <table style="border-collapse:collapse"><tr><th style="text-align:left;padding:4px 12px 4px 0">Category</th><th style="text-align:right;padding:4px 0">Bikes</th></tr>${counts}</table>
    <p>Past weeks can be downloaded from the invoice page: <a href="https://booking.cyclecourierco.com/invoices">booking.cyclecourierco.com/invoices</a></p>`;
  const res = await trackedFetch("resend", "bike category export", "https://api.resend.com/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>",
      to: RECIPIENTS,
      reply_to: "Info@cyclecourierco.com",
      subject,
      html: applyEmailBrand(html, { subject, eyebrow: "Internal report", wide: true }),
      attachments: [{ filename: `bike-categories-${weekStart}.csv`, content: toBase64(csv) }],
    }),
  });
  if (!res.ok) throw new Error(`email failed [${res.status}]`);
}

async function purgeOld() {
  const cutoff = addDays(londonDay(new Date()), -RETENTION_DAYS);
  const { data } = await admin.from("bike_category_exports").select("id,file_path").lt("week_start", cutoff);
  if (!data?.length) return;
  const paths = data.map((r) => r.file_path).filter(Boolean) as string[];
  if (paths.length) await admin.storage.from(BUCKET).remove(paths);
  await admin.from("bike_category_exports").delete().lt("week_start", cutoff);
}

async function runWeekly(weekStart: string, force: boolean) {
  const weekEnd = addDays(weekStart, 6);

  // Claim the week first so two runs cannot both produce and email a file.
  const { error: claimError } = await admin.from("bike_category_exports")
    .insert({ week_start: weekStart, week_end: weekEnd, status: "running" });
  if (claimError) {
    if (claimError.code !== "23505") throw new Error(`claim failed: ${claimError.message}`);
    const { data: existing } = await admin.from("bike_category_exports")
      .select("status,updated_at").eq("week_start", weekStart).maybeSingle();
    const fresh = existing && Date.now() - new Date(existing.updated_at).getTime() < 10 * 60_000;
    if (existing?.status === "running" && fresh) return { skipped: "already running" };
    if (existing?.status === "done" && !force) return { skipped: "already done" };
    await admin.from("bike_category_exports")
      .update({ status: "running", error: null, updated_at: new Date().toISOString() })
      .eq("week_start", weekStart);
  }

  try {
    const { rows, orderCount } = await buildRows(weekStart, weekEnd);
    const csv = rowsToCsv(rows);
    const path = `weekly/${weekStart}.csv`;
    const { error: upError } = await admin.storage.from(BUCKET)
      .upload(path, new Blob([csv], { type: "text/csv" }), { upsert: true, contentType: "text/csv" });
    if (upError) throw new Error(`file save failed: ${upError.message}`);

    await admin.from("bike_category_exports").update({
      file_path: path, order_count: orderCount, bike_count: rows.length, updated_at: new Date().toISOString(),
    }).eq("week_start", weekStart);

    await sendWeeklyEmail(weekStart, weekEnd, rows, orderCount, csv);
    await admin.from("bike_category_exports").update({
      status: "done", error: null, emailed_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }).eq("week_start", weekStart);
    await purgeOld().catch(() => {});
    return { ok: true, week_start: weekStart, orders: orderCount, bikes: rows.length };
  } catch (e) {
    const message = e instanceof Error ? e.message.slice(0, 300) : "export failed";
    console.error(`[bike-category-export] weekly ${weekStart} failed: ${message}`);
    await admin.from("bike_category_exports")
      .update({ status: "failed", error: message, updated_at: new Date().toISOString() })
      .eq("week_start", weekStart);
    throw new Error(message);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const caller = await identifyCaller(req);
  const allowed = caller && (caller.kind === "cron" || caller.kind === "service" || caller.roles.includes("admin"));
  if (!allowed) return json({ error: "Not allowed" }, caller ? 403 : 401);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const body = parsed.data;

  try {
    if (body.mode === "weekly") {
      const weekStart = body.week_start ?? lastCompleteWeekStart();
      if (new Date(`${weekStart}T00:00:00Z`).getUTCDay() !== 1) return json({ error: "week_start must be a Monday" }, 400);
      if (addDays(weekStart, 6) >= londonDay(new Date())) return json({ error: "That week has not finished yet" }, 400);
      return json(await runWeekly(weekStart, body.force === true));
    }

    if (body.mode === "manual") {
      if (body.to < body.from) return json({ error: "The end date is before the start date" }, 400);
      const span = (Date.parse(body.to) - Date.parse(body.from)) / 86_400_000;
      if (span > MAX_MANUAL_DAYS) return json({ error: "Please choose a range of a year or less" }, 400);
      const { rows, orderCount } = await buildRows(body.from, body.to, body.customer_id);
      return json({
        filename: `bike-categories-${body.from}-to-${body.to}.csv`,
        csv: rowsToCsv(rows), orders: orderCount, bikes: rows.length,
      });
    }

    const { data: row } = await admin.from("bike_category_exports").select("file_path,week_start").eq("id", body.id).maybeSingle();
    if (!row?.file_path) return json({ error: "File not found" }, 404);
    const { data: signed, error } = await admin.storage.from(BUCKET).createSignedUrl(row.file_path, 60, {
      download: `bike-categories-${row.week_start}.csv`,
    });
    if (error || !signed) return json({ error: "Could not prepare the file" }, 500);
    return json({ url: signed.signedUrl });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Export failed" }, 500);
  }
});
