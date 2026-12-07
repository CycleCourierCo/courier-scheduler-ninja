// Sends a WhatsApp payment reminder for one overdue invoice, all of a customer's overdue invoices,
// or (all: true) one reminder to every customer covering all their unpaid invoices.
// Admin / CS only. Phone: the number staff saved for reminders (invoice_reminder_contacts),
// otherwise the customer account linked by QuickBooks customer id. savePhone stores/clears that number.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { identifyCaller } from "../_shared/staffAuth.ts";
import { customerKey, daysOverdue, groupUnpaidByCustomer, isOverdue, reminderTemplateFor } from "../_shared/invoiceChaseGroups.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const money = (n: number) => `£${Number(n || 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ukToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const toE164 = (p: string) => {
  let d = String(p || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = "44" + d.slice(1);
  return d.length >= 10 && d.length <= 15 ? `+${d}` : null;
};

type Profile = { name?: string | null; company_name?: string | null; phone?: string | null } | null;

/** Template + wording for one customer's unpaid invoices (sorted oldest due date first). */
function buildMessage(invoices: any[], profile: Profile, today: string, fmtDate: (d: string) => string) {
  const inv = invoices[0];
  const first = (profile?.name || inv.customer_name || "there").split(" ")[0] || "there";
  const template = reminderTemplateFor(invoices, today);
  const numbers = invoices.map((i) => `#${i.doc_number || i.quickbooks_invoice_id}`).join(", ").slice(0, 300);
  const totalOwed = invoices.reduce((s, i) => s + Number(i.balance), 0);
  const end = "or reply to this message if you have any questions. Thank you.";
  let params: Record<string, string>, preview: string;
  if (template === "invoice_payment_reminder") {
    params = {
      customer_name: first,
      invoice_number: String(inv.doc_number || inv.quickbooks_invoice_id),
      amount_due: money(Number(inv.balance)),
      due_date: fmtDate(inv.due_date),
      days_overdue: String(daysOverdue(inv.due_date, today)),
    };
    preview = `Hi ${params.customer_name}, this is a friendly reminder from Cycle Courier Co regarding invoice #${params.invoice_number} for ${params.amount_due}, which was due on ${params.due_date} (${params.days_overdue} days overdue). Please arrange payment at your earliest convenience, ${end}`;
  } else if (template === "invoice_due_reminder") {
    params = {
      customer_name: first,
      invoice_number: String(inv.doc_number || inv.quickbooks_invoice_id),
      amount_due: money(Number(inv.balance)),
      due_date: fmtDate(inv.due_date || today),
    };
    preview = `Hi ${params.customer_name}, this is a friendly reminder from Cycle Courier Co regarding invoice #${params.invoice_number} for ${params.amount_due}, which is due for payment on ${params.due_date}. Please arrange payment by then, ${end}`;
  } else if (template === "customer_account_reminder") {
    params = {
      customer_name: first,
      invoice_count: String(invoices.length),
      amount_due: money(totalOwed),
      invoice_numbers: numbers,
      days_overdue: String(daysOverdue(inv.due_date, today)),
    };
    preview = `Hi ${params.customer_name}, this is a friendly reminder from Cycle Courier Co that ${params.invoice_count} invoices on your account are overdue, totalling ${params.amount_due} (${params.invoice_numbers}). The oldest is ${params.days_overdue} days overdue. Please arrange payment at your earliest convenience, ${end}`;
  } else {
    params = {
      customer_name: first,
      invoice_count: String(invoices.length),
      amount_due: money(totalOwed),
      invoice_numbers: numbers,
      overdue_amount: money(invoices.filter((i) => isOverdue(i, today)).reduce((s, i) => s + Number(i.balance), 0)),
    };
    preview = `Hi ${params.customer_name}, this is a friendly reminder from Cycle Courier Co that ${params.invoice_count} invoices on your account are unpaid, totalling ${params.amount_due} (${params.invoice_numbers}). Of this, ${params.overdue_amount} is past its due date. Please arrange payment at your earliest convenience, ${end}`;
  }
  return { template, params, preview };
}

async function sendTemplate(phone: string, template: string, params: Record<string, string>) {
  const KEY = Deno.env.get("SENDZEN_API_KEY");
  if (!KEY) return { ok: false, status: 500, text: "not configured" };
  const r = await fetch("https://api.sendzen.io/v1/messages", {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      to: phone, from: "441217980767", type: "template",
      template: {
        name: template, lang_code: "en_GB",
        components: [{ type: "body", parameters: Object.entries(params).map(([k, v]) => ({ type: "text", parameter_name: k, text: v })) }],
      },
    }),
  });
  return { ok: r.ok, status: r.status, text: await r.text() };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const caller = await identifyCaller(req);
    if (!caller) return json({ error: "Unauthorized" }, 401);
    if (caller.kind === "user" && !caller.roles.some((r) => ["admin", "cs_agent"].includes(r))) {
      return json({ error: "Admin or customer service access required" }, 403);
    }
    const body = await req.json().catch(() => ({}));
    const send = body?.send === true;
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const today = ukToday();
    const fmtDate = (d: string) => new Date(`${String(d).slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });
    const cols = "quickbooks_invoice_id, doc_number, customer_name, qb_customer_id, due_date, balance, deleted";

    const loadOpen = async () => {
      const rows: any[] = [];
      for (let from = 0; from < 10000; from += 1000) {
        const { data, error } = await db.from("quickbooks_invoice_status").select(cols)
          .eq("deleted", false).gt("balance", 0).order("quickbooks_invoice_id").range(from, from + 999);
        if (error) throw new Error("load failed");
        rows.push(...(data || []));
        if (!data || data.length < 1000) break;
      }
      return groupUnpaidByCustomer(rows, today);
    };

    // Save (or clear, with an empty number) the number reminders go to for one customer.
    if (body?.savePhone && typeof body.savePhone === "object") {
      const key = customerKey(String(body.savePhone.customerName || "").slice(0, 200));
      const raw = String(body.savePhone.phone ?? "").trim().slice(0, 40);
      const group = key ? (await loadOpen()).find((g) => g.key === key) : null;
      if (!group) return json({ error: "Customer not found" }, 404);
      if (!raw) {
        const { error } = await db.from("invoice_reminder_contacts").delete().eq("customer_key", key);
        if (error) return json({ error: "Couldn't remove the number" }, 500);
        return json({ ok: true, phone: "" });
      }
      const phone = toE164(raw);
      if (!phone) return json({ error: "That doesn't look like a valid phone number" }, 400);
      const { error } = await db.from("invoice_reminder_contacts").upsert({
        customer_key: key, customer_name: group.customerName, qb_customer_id: group.qbCustomerId, phone,
        updated_by: caller.kind === "user" ? caller.userId ?? null : null, updated_at: new Date().toISOString(),
      });
      if (error) return json({ error: "Couldn't save the number" }, 500);
      return json({ ok: true, phone });
    }

    if (body?.all === true) {
      let groups;
      try { groups = await loadOpen(); } catch { return json({ error: "Couldn't load invoices" }, 500); }
      const qbIds = [...new Set(groups.map((g) => g.qbCustomerId).filter(Boolean))] as string[];
      const phones = new Map<string, Profile>();
      for (let i = 0; i < qbIds.length; i += 200) {
        const { data: profs } = await db.from("profiles").select("name, company_name, phone, quickbooks_customer_id")
          .in("quickbooks_customer_id", qbIds.slice(i, i + 200)).not("phone", "is", null);
        for (const p of profs || []) if (!phones.has(p.quickbooks_customer_id)) phones.set(p.quickbooks_customer_id, p);
      }
      const saved = new Map<string, string>();
      const { data: contacts } = await db.from("invoice_reminder_contacts").select("customer_key, phone").limit(5000);
      for (const c of contacts || []) saved.set(c.customer_key, c.phone);
      const rows = groups.map((g) => {
        const profile = g.qbCustomerId ? phones.get(g.qbCustomerId) || null : null;
        const savedPhone = saved.get(g.key) || "";
        return { g, profile, phone: toE164(savedPhone || profile?.phone || ""), savedPhone: !!savedPhone };
      });
      const customers: any[] = [];
      let sent = 0, failed = 0, noPhone = 0;
      if (send && !Deno.env.get("SENDZEN_API_KEY")) return json({ error: "WhatsApp service not configured" }, 500);
      for (const { g, profile, phone, savedPhone } of rows) {
        let result: string | undefined;
        if (send) {
          if (!phone) { result = "no_phone"; noPhone++; }
          else {
            const m = buildMessage(g.invoices, profile, today, fmtDate);
            const r = await sendTemplate(phone, m.template, m.params).catch(() => ({ ok: false, status: 0, text: "" }));
            if (r.ok) { result = "sent"; sent++; }
            else { result = "failed"; failed++; console.error(`Invoice chaser (all) failed [${r.status}] ${m.template}`); }
          }
        }
        customers.push({
          name: g.customerName, count: g.invoices.length, total: g.total, overdueCount: g.overdueCount, overdueTotal: g.overdueTotal,
          oldestDays: g.oldestDays, phone: phone || "", savedPhone, hasPhone: !!phone, result,
        });
      }
      return json({ customers, sent, failed, noPhone });
    }

    let invoices: any[] = [];
    if (typeof body?.customerName === "string" && body.customerName.trim()) {
      const name = body.customerName.trim().slice(0, 200);
      const { data } = await db.from("quickbooks_invoice_status").select(cols)
        .eq("customer_name", name).eq("deleted", false).gt("balance", 0);
      invoices = (data || []).filter((i: any) => i.due_date && daysBetween(String(i.due_date).slice(0, 10), today) >= 1);
      if (!invoices.length) return json({ error: "This customer has no overdue invoices" }, 400);
    } else {
      const invoiceId = String(body?.invoiceId || "");
      if (!/^[0-9A-Za-z_-]{1,40}$/.test(invoiceId)) return json({ error: "Invalid invoice" }, 400);
      const { data: inv } = await db.from("quickbooks_invoice_status").select(cols).eq("quickbooks_invoice_id", invoiceId).maybeSingle();
      if (!inv || inv.deleted) return json({ error: "Invoice not found" }, 404);
      const d = inv.due_date ? daysBetween(String(inv.due_date).slice(0, 10), today) : 0;
      if (!(Number(inv.balance) > 0) || d < 1) return json({ error: "This invoice is not overdue" }, 400);
      invoices = [inv];
    }
    invoices.sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
    const inv = invoices[0];
    let profile: Profile = null;
    const qbId = invoices.find((i) => i.qb_customer_id)?.qb_customer_id;
    if (qbId) {
      const { data } = await db.from("profiles").select("name, company_name, phone")
        .eq("quickbooks_customer_id", qbId).not("phone", "is", null).limit(1).maybeSingle();
      profile = data;
    }
    const { data: savedContact } = await db.from("invoice_reminder_contacts").select("phone")
      .eq("customer_key", customerKey(inv.customer_name)).maybeSingle();
    if (savedContact?.phone) profile = { ...(profile || {}), phone: savedContact.phone };
    const { template, params, preview } = buildMessage(invoices, profile, today, fmtDate);
    const list = invoices.map((i) => ({ number: String(i.doc_number || i.quickbooks_invoice_id), balance: Number(i.balance), due: fmtDate(i.due_date), days: daysBetween(String(i.due_date).slice(0, 10), today) }));

    if (!send) return json({ phone: profile?.phone || "", preview, params, template, invoices: list });

    const phone = toE164(typeof body?.phone === "string" && body.phone.trim() ? body.phone : profile?.phone || "");
    if (!phone) return json({ error: "No valid phone number for this customer" }, 400);
    if (!Deno.env.get("SENDZEN_API_KEY")) return json({ error: "WhatsApp service not configured" }, 500);
    const r = await sendTemplate(phone, template, params);
    const text = r.text;
    if (!r.ok) {
      console.error(`Invoice chaser failed [${r.status}]`);
      return json({ error: "WhatsApp send failed. Check the template is approved in the WhatsApp Centre.", status: r.status, details: text.slice(0, 300) }, 502);
    }
    return json({ ok: true });
  } catch (_e) {
    console.error("send-invoice-chaser error");
    return json({ error: "Something went wrong" }, 500);
  }
});
