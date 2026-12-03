// Daily check: rolls fuel card prices onto the new week and reminds admins (email + WhatsApp)
// about cards still missing a weekly price. Called by the scheduler only.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { z } from "npm:zod@3.23.8";
import { identifyCaller } from "../_shared/staffAuth.ts";
import { applyTemplateToPayload, saveSample } from "../_shared/emailTemplates.ts";
import { toWhatsAppNumber } from "../_shared/repairWhatsApp.ts";
import { currentWeek, dowOf, formatWeek, londonToday, missingWeeks, type WeekRange } from "../_shared/fuelCardWeek.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const FROM = "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>";
const LINK = "https://booking.cyclecourierco.com/fuel-finder#fuel-cards";
const WHATSAPP_FROM = "441217980767";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const Body = z.object({ force: z.boolean().optional(), dry_run: z.boolean().optional() });

interface Item { card_id: string; card_name: string; week: WeekRange; kind: "advance" | "start" }

async function sendEmail(to: string[], subject: string, html: string) {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey || !to.length) return false;
  const tpl: any = await applyTemplateToPayload("internal.fuel_price_reminder", { to, subject, html });
  if (!tpl) return true; // switched off in the Email Centre
  saveSample("internal.fuel_price_reminder", tpl.subject, tpl.html);
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to, ...(tpl.cc ? { cc: tpl.cc } : {}), ...(tpl.bcc ? { bcc: tpl.bcc } : {}), reply_to: "Info@cyclecourierco.com", subject: tpl.subject, html: tpl.html }),
  });
  if (!r.ok) console.error(`fuel price reminder email failed [${r.status}]`);
  return r.ok;
}

async function sendWhatsApp(numbers: string[], count: number, details: string) {
  const key = Deno.env.get("SENDZEN_API_KEY");
  if (!key) return 0;
  let sent = 0;
  for (const n of numbers) {
    const to = toWhatsAppNumber(n);
    if (!to) continue;
    try {
      const r = await fetch("https://api.sendzen.io/v1/messages", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          to, from: WHATSAPP_FROM, type: "template",
          template: {
            name: "fuel_price_reminder", lang_code: "en_GB",
            components: [{ type: "body", parameters: [
              { type: "text", parameter_name: "card_count", text: String(count) },
              { type: "text", parameter_name: "card_details", text: details.slice(0, 900) },
            ] }],
          },
        }),
      });
      await r.text();
      if (r.ok) sent++;
      else console.error(`fuel price reminder WhatsApp failed [${r.status}]`);
    } catch (_e) {
      console.error("fuel price reminder WhatsApp error");
    }
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const caller = await identifyCaller(req);
    if (!caller || caller.kind === "user") return json({ error: "Unauthorized" }, 401);
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
    const { force, dry_run } = parsed.data;

    // Scheduled twice (08:00 and 09:00 UTC) so one of them is 9am in the UK all year.
    const londonHour = Number(new Date().toLocaleString("en-GB", { timeZone: "Europe/London", hour: "2-digit", hour12: false }));
    if (!force && !dry_run && londonHour !== 9) return json({ skipped: "not 9am UK" });

    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const today = londonToday();
    const rolled = dry_run ? 0 : (await sb.rpc("fuel_card_roll_prices")).data ?? 0;

    const [{ data: settings }, { data: cards, error: cardsErr }] = await Promise.all([
      sb.from("fuel_price_reminder_settings").select("reminder_dow, extra_emails, whatsapp_numbers").eq("id", 1).maybeSingle(),
      sb.from("fuel_cards").select("id, card_name, week_start_dow, week_end_dow").eq("is_active", true).eq("needs_weekly_price", true),
    ]);
    if (cardsErr) throw cardsErr;
    const reminderDow = settings?.reminder_dow ?? 5;
    const ids = (cards || []).map((c: any) => c.id);
    if (!ids.length) return json({ rolled, items: 0 });
    const since = new Date(Date.parse(today) - 14 * 86400000).toISOString().slice(0, 10);
    const { data: prices, error: pricesErr } = await sb.from("fuel_card_weekly_prices")
      .select("card_id, week_start, price_per_litre").in("card_id", ids).gte("week_start", since);
    if (pricesErr) throw pricesErr;

    // Advance reminder on the reminder day; a second one on the week's first day if still missing.
    const isReminderDay = dowOf(today) === reminderDow;
    const items: Item[] = [];
    for (const c of cards as any[]) {
      const cur = currentWeek(today, c);
      for (const week of missingWeeks(today, c, prices || [], reminderDow)) {
        const startsToday = week.start === today && week.start === cur.start;
        if (startsToday) items.push({ card_id: c.id, card_name: c.card_name, week, kind: "start" });
        else if (isReminderDay || dry_run) items.push({ card_id: c.id, card_name: c.card_name, week, kind: "advance" });
      }
    }
    if (dry_run) return json({ today, reminder_dow: reminderDow, would_send: items.map((i) => ({ card: i.card_name, week: formatWeek(i.week), kind: i.kind })) });
    if (!items.length) return json({ rolled, items: 0 });

    // Claim first so a repeat run never sends the same reminder twice.
    const { data: claimed, error: claimErr } = await sb.from("fuel_price_reminder_log")
      .upsert(items.map((i) => ({ card_id: i.card_id, week_start: i.week.start, kind: i.kind })), { onConflict: "card_id,week_start,kind", ignoreDuplicates: true })
      .select("id, card_id, week_start, kind");
    if (claimErr) throw claimErr;
    const fresh = items.filter((i) => (claimed || []).some((c: any) => c.card_id === i.card_id && c.week_start === i.week.start && c.kind === i.kind));
    if (!fresh.length) return json({ rolled, items: 0, already_sent: items.length });

    const { data: roleRows } = await sb.from("user_roles").select("user_id").eq("role", "admin");
    const adminIds = [...new Set((roleRows || []).map((r: any) => r.user_id as string))];
    const { data: profiles } = adminIds.length
      ? await sb.from("profiles").select("email, account_status").in("id", adminIds)
      : { data: [] as any[] };
    const emails = [...new Set([
      ...(profiles || []).filter((p: any) => p.email && !["suspended", "rejected"].includes(p.account_status)).map((p: any) => String(p.email).toLowerCase()),
      ...(settings?.extra_emails || []).map((e: string) => e.trim().toLowerCase()).filter((e: string) => EMAIL_RE.test(e)),
    ])];

    const late = fresh.some((i) => i.kind === "start");
    const rows = fresh.map((i) => `<li><strong>${esc(i.card_name)}</strong>: ${esc(formatWeek(i.week))}${i.kind === "start" ? " (this week has started)" : ""}</li>`).join("");
    const html = `<p>${late ? "A fuel card's pricing week has started without a price." : "This week's fuel card prices are due."} Please enter the price for:</p><ul>${rows}</ul>` +
      `<p>Once every card has its price, Fuel Finder shows which card is cheapest to use.</p><p><a href="${LINK}">Enter fuel card prices</a></p>`;
    const subject = `Fuel cards: ${fresh.length} weekly price${fresh.length === 1 ? "" : "s"} needed`;
    const emailed = await sendEmail(emails, subject, html);
    const details = fresh.map((i) => `${i.card_name} (${formatWeek(i.week)})`).join("; ");
    const whatsapp = await sendWhatsApp(settings?.whatsapp_numbers || [], fresh.length, details);

    // Nothing went out: release the claim so a later run can try again.
    if (!emailed && !whatsapp) await sb.from("fuel_price_reminder_log").delete().in("id", (claimed || []).map((c: any) => c.id));
    return json({ rolled, items: fresh.length, emailed, whatsapp });
  } catch (_e) {
    console.error("fuel-price-reminder failed");
    return json({ error: "Reminder failed" }, 500);
  }
});
