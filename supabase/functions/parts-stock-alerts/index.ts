// Low-stock alert for one part (email + WhatsApp). Queued by the parts_inventory_items
// trigger when a part first drops to its "warn me below" level; never called by the browser.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { z } from "npm:zod@3.23.8";
import { identifyCaller } from "../_shared/staffAuth.ts";
import { applyTemplateToPayload, saveSample } from "../_shared/emailTemplates.ts";
import { emailShell, emailUI } from "../_shared/emailLayout.ts";
import { toWhatsAppNumber } from "../_shared/repairWhatsApp.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const FROM = "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>";
const APP = "https://booking.cyclecourierco.com";
const WHATSAPP_FROM = "441217980767";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TEMPLATE_KEY = "internal.parts_low_stock";
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const Body = z.object({ item_id: z.string().uuid() });

async function sendEmail(to: string[], subject: string, html: string) {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey || !to.length) return false;
  const tpl: any = await applyTemplateToPayload(TEMPLATE_KEY, { to, subject, html });
  if (!tpl) return true; // switched off in the Email Centre
  saveSample(TEMPLATE_KEY, tpl.subject, tpl.html);
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to, ...(tpl.cc ? { cc: tpl.cc } : {}), ...(tpl.bcc ? { bcc: tpl.bcc } : {}), reply_to: "Info@cyclecourierco.com", subject: tpl.subject, html: tpl.html }),
  });
  if (!r.ok) console.error(`low stock email failed [${r.status}]`);
  return r.ok;
}

// Template "parts_low_stock" (stock_room, part_name, stock_left) works outside WhatsApp's
// 24-hour window once approved; the plain message is tried if the template is refused.
async function sendWhatsApp(numbers: string[], room: string, part: string, left: string) {
  const key = Deno.env.get("SENDZEN_API_KEY");
  if (!key) return 0;
  const post = (payload: unknown) => fetch("https://api.sendzen.io/v1/messages", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  let sent = 0;
  for (const n of numbers) {
    const to = toWhatsAppNumber(n);
    if (!to) continue;
    try {
      let r = await post({
        to, from: WHATSAPP_FROM, type: "template",
        template: { name: "parts_low_stock", lang_code: "en_GB", components: [{ type: "body", parameters: [
          { type: "text", parameter_name: "stock_room", text: room },
          { type: "text", parameter_name: "part_name", text: part.slice(0, 200) },
          { type: "text", parameter_name: "stock_left", text: left },
        ] }] },
      });
      await r.text();
      if (!r.ok) {
        console.error(`low stock WhatsApp template failed [${r.status}]`);
        r = await post({ to, from: WHATSAPP_FROM, type: "text", text: { body: `Low stock — ${room}: ${part} has ${left} left. Time to reorder.` } });
        await r.text();
      }
      if (r.ok) sent++;
    } catch (_e) {
      console.error("low stock WhatsApp error");
    }
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const caller = await identifyCaller(req);
    if (!caller || (caller.kind !== "cron" && caller.kind !== "service")) return json({ error: "Not allowed" }, 403);
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);

    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: item } = await sb.from("parts_inventory_items").select("*").eq("id", parsed.data.item_id).maybeSingle();
    if (!item || item.archived_at || item.low_stock_level == null) return json({ skipped: "not found" });
    const free = Number(item.quantity) - Number(item.reserved_qty);
    if (free > Number(item.low_stock_level)) return json({ skipped: "restocked" });

    const { data: settings } = await sb.from("parts_inventory_alert_settings").select("emails, whatsapp_numbers").eq("kind", item.kind).maybeSingle();
    const room = item.kind === "van" ? "Van parts" : "Bike parts";
    const unit = item.is_bulk ? " L" : "";
    const left = `${free}${unit}`;
    const link = `${APP}${item.kind === "van" ? "/fleet/parts" : "/parts-stock"}?low=1`;
    const emails = [...new Set((settings?.emails ?? []).map((e: string) => e.trim().toLowerCase()).filter((e: string) => EMAIL_RE.test(e)))] as string[];

    const subject = `Low stock: ${item.name} (${left} left)`;
    const html = emailShell([
      emailUI.heading(`${esc(item.name)} is running low`),
      emailUI.paragraph(`${esc(room)} stock has dropped to the level you asked to be warned at.`),
      emailUI.detailPanel([
        { label: "Left", value: esc(left) },
        { label: "Warn below", value: esc(`${Number(item.low_stock_level)}${unit}`) },
        ...(item.part_number ? [{ label: "Part number", value: esc(item.part_number), mono: true }] : []),
        ...(item.supplier ? [{ label: "Supplier", value: esc(item.supplier) }] : []),
      ]),
      emailUI.paragraph(`<a href="${link}">Open ${esc(room.toLowerCase())} stock</a>`),
    ].join(""), { subject, preheader: `${left} left — time to reorder`, eyebrow: "STOCK", chevron: true, legalFooter: false });

    const emailed = await sendEmail(emails, subject, html);
    const whatsapp = await sendWhatsApp(settings?.whatsapp_numbers ?? [], room, item.name, left);
    return json({ emailed, whatsapp });
  } catch (_e) {
    console.error("parts-stock-alerts failed");
    return json({ error: "Alert failed" }, 500);
  }
});
