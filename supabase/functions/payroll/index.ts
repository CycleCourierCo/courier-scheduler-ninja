// Payroll: QuickBooks bills for approved timeslips (drivers and workshop), the weekly
// pay summary by WhatsApp, and the QuickBooks account list for the payroll settings.
// Called by the database when a timeslip is approved, by the Monday schedule, and by admins.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { z } from "npm:zod@3.23.8";
import { identifyCaller } from "../_shared/staffAuth.ts";
import { getQuickBooksToken } from "../_shared/quickbooksToken.ts";
import { toWhatsAppNumber } from "../_shared/repairWhatsApp.ts";
import {
  addDays, driverBillLines, londonToday, mechanicBillLines, money, payDateFor, payDetailsLine, payrollWhatsAppText,
  shortDate, summarisePayroll, trainingLabel, weekLabel, weekPaidOn, weekStartOf, type BillLine, type PayrollSummary,
} from "../_shared/payroll.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const WHATSAPP_FROM = "441217980767";
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("bill"), kind: z.enum(["driver", "mechanic"]), id: z.string().uuid() }),
  z.object({ action: z.literal("bills_for_week"), week_start: DATE }),
  z.object({ action: z.literal("send_summary"), week_start: DATE }),
  z.object({ action: z.literal("accounts") }),
  z.object({ action: z.literal("ensure_vendor"), user_id: z.string().uuid() }),
  z.object({ action: z.literal("ensure_vendors") }),
  z.object({ action: z.literal("vendor_status") }),
  z.object({ action: z.literal("weekly"), force: z.boolean().optional() }),
]);

type Kind = "driver" | "mechanic";
const TABLE: Record<Kind, string> = { driver: "timeslips", mechanic: "mechanic_timeslips" };
const qbEsc = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

interface Qb { base: string; headers: Record<string, string> }
async function qbConnect(sb: any): Promise<Qb | null> {
  const t = await getQuickBooksToken(sb);
  if (!t) return null;
  return {
    base: `https://quickbooks.api.intuit.com/v3/company/${t.company_id}`,
    headers: { Authorization: `Bearer ${t.access_token}`, Accept: "application/json", "Content-Type": "application/json" },
  };
}
async function qbQuery(qb: Qb, query: string, entity: string): Promise<any[]> {
  const r = await fetch(`${qb.base}/query?query=${encodeURIComponent(query)}&minorversion=70`, { headers: qb.headers });
  const text = await r.text();
  if (!r.ok) throw new Error(`QuickBooks lookup failed (${r.status})`);
  return JSON.parse(text)?.QueryResponse?.[entity] ?? [];
}
async function qbPost(qb: Qb, path: string, body: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  const r = await fetch(`${qb.base}/${path}?minorversion=70`, { method: "POST", headers: qb.headers, body: JSON.stringify(body) });
  const text = await r.text();
  let data: any = null;
  try { data = JSON.parse(text); } catch (_e) { /* not JSON */ }
  return { ok: r.ok, status: r.status, data };
}

/**
 * Finds the person's QuickBooks supplier (saved link → email → name) or creates one.
 * A new supplier is created with the name only: no email address is ever put on it.
 */
async function vendorFor(sb: any, qb: Qb, person: { id: string; name: string; email: string }): Promise<string> {
  const { data: link } = await sb.from("payroll_vendor_links").select("quickbooks_vendor_id").eq("user_id", person.id).maybeSingle();
  if (link?.quickbooks_vendor_id) return link.quickbooks_vendor_id;
  const name = (person.name || person.email || "").trim().slice(0, 90);
  if (!name) throw new Error("This person has no name or email to match a QuickBooks supplier");
  let found: any = null;
  if (person.email) {
    try { found = (await qbQuery(qb, `SELECT Id, DisplayName FROM Vendor WHERE PrimaryEmailAddr = '${qbEsc(person.email)}'`, "Vendor"))[0]; } catch (_e) { /* fall through to name */ }
  }
  const byName = async (n: string) => (await qbQuery(qb, `SELECT Id, DisplayName FROM Vendor WHERE DisplayName = '${qbEsc(n)}'`, "Vendor"))[0];
  if (!found) found = await byName(name);
  if (!found) {
    for (const display of [name, `${name} (Staff)`.slice(0, 100)]) {
      const res = await qbPost(qb, "vendor", { DisplayName: display });
      if (res.ok && res.data?.Vendor?.Id) { found = res.data.Vendor; break; }
      found = await byName(display); // another approval may have just created it
      if (found) break;
    }
  }
  if (!found?.Id) throw new Error("Could not find or create the QuickBooks supplier for this person");
  await sb.from("payroll_vendor_links").upsert({ user_id: person.id, quickbooks_vendor_id: String(found.Id), vendor_name: found.DisplayName ?? name }, { onConflict: "user_id", ignoreDuplicates: true });
  return String(found.Id);
}

/** Active drivers and mechanics: the people who are paid from timeslips. */
async function payrollStaff(sb: any): Promise<{ id: string; name: string; email: string }[]> {
  const roles = ["driver", "mechanic"];
  const [ur, pr] = await Promise.all([
    sb.from("user_roles").select("user_id").in("role", roles).limit(5000),
    sb.from("profiles").select("id").in("role", roles).limit(5000),
  ]);
  if (ur.error) throw ur.error;
  if (pr.error) throw pr.error;
  const ids = [...new Set([...(ur.data || []).map((r: any) => r.user_id), ...(pr.data || []).map((r: any) => r.id)])];
  const out: { id: string; name: string; email: string }[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await sb.from("profiles").select("id, name, email, is_active").in("id", ids.slice(i, i + 200));
    if (error) throw error;
    for (const p of data || []) if (p.is_active !== false) out.push({ id: p.id, name: p.name ?? "", email: p.email ?? "" });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

async function vendorStatus(sb: any) {
  const staff = await payrollStaff(sb);
  const { data: links, error } = await sb.from("payroll_vendor_links").select("user_id").limit(5000);
  if (error) throw error;
  const linked = new Set((links || []).map((l: any) => l.user_id));
  const missing = staff.filter((p) => !linked.has(p.id));
  return { staff, missing };
}

/** Creates or links the supplier for every active driver and mechanic who has none yet. */
async function ensureVendors(sb: any) {
  const { staff, missing } = await vendorStatus(sb);
  const base = { staff: staff.length, linked: staff.length - missing.length };
  if (!missing.length) return { ...base, created: 0, failed: 0, remaining: 0 };
  const qb = await qbConnect(sb);
  if (!qb) return { ...base, created: 0, failed: missing.length, remaining: missing.length, first_error: "QuickBooks is not connected" };
  const deadline = Date.now() + 100_000;
  let created = 0, failed = 0, firstError: string | undefined;
  // One at a time: stops the same supplier being created twice.
  for (const p of missing) {
    if (Date.now() > deadline) break;
    try { await vendorFor(sb, qb, p); created++; }
    catch (e) {
      failed++;
      if (!firstError) firstError = `${p.name || "Someone"}: ${e instanceof Error && /supplier|QuickBooks/.test(e.message) ? e.message : "supplier could not be created"}`;
    }
  }
  return { ...base, linked: base.linked + created, created, failed, remaining: missing.length - created - failed, first_error: firstError };
}

type BillOutcome = "created" | "exists" | "skipped" | "busy" | "failed";

/** Creates the QuickBooks bill for one approved timeslip. Claims the slip first so it can never be billed twice. */
async function createBill(sb: any, qb: Qb | null, settings: any, kind: Kind, id: string): Promise<{ outcome: BillOutcome; reason?: string }> {
  const table = TABLE[kind];
  const { data: slip } = await sb.from(table).select("*").eq("id", id).maybeSingle();
  if (!slip) return { outcome: "skipped", reason: "Timeslip not found" };
  if (slip.quickbooks_bill_id) return { outcome: "exists" };
  if (slip.status !== "approved") return { outcome: "skipped", reason: "Not approved" };
  let lines: BillLine[] = kind === "driver" ? driverBillLines(slip) : mechanicBillLines(slip);
  const total = Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
  if (!lines.length || total <= 0) return { outcome: "skipped", reason: "Nothing to pay" };

  const fail = async (reason: string) => {
    await sb.from(table).update({ quickbooks_bill_error: reason.slice(0, 300), quickbooks_bill_claimed_at: null }).eq("id", id).is("quickbooks_bill_id", null);
    return { outcome: "failed" as const, reason };
  };
  const accountId = kind === "driver" ? settings?.driver_account_id : settings?.mechanic_account_id;
  if (!accountId) return fail("Choose the QuickBooks account for pay in Payroll first");
  if (!qb) return fail("QuickBooks is not connected");

  const stale = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  const { data: claimed } = await sb.from(table).update({ quickbooks_bill_claimed_at: new Date().toISOString() })
    .eq("id", id).is("quickbooks_bill_id", null)
    .or(`quickbooks_bill_claimed_at.is.null,quickbooks_bill_claimed_at.lt.${stale}`).select("id");
  if (!claimed?.length) return { outcome: "busy" };

  try {
    const { data: person } = await sb.from("profiles").select("id, name, email").eq("id", slip.driver_id).maybeSingle();
    if (!person) return fail("The person on this timeslip no longer exists");
    // A trainer's extra timeslip: the bill says whose run it was.
    const training = kind === "driver" && slip.is_training === true;
    let trainedName: string | null = null;
    if (training) {
      if (slip.trained_driver_id) {
        const { data: trained } = await sb.from("profiles").select("name").eq("id", slip.trained_driver_id).maybeSingle();
        trainedName = trained?.name ?? null;
      }
    }
    if (kind === "driver") {
      let routeName: string | null = null;
      if (slip.saved_route_id) {
        const { data: route } = await sb.from("saved_routes").select("name").eq("id", slip.saved_route_id).maybeSingle();
        routeName = route?.name ?? null;
      }
      lines = driverBillLines(slip, { trainedName, routeName });
    }
    const docNumber = `${kind === "driver" ? "TS" : "WS"}-${String(id).replace(/-/g, "").slice(0, 12).toUpperCase()}`;
    // A bill from an earlier attempt that timed out is reused rather than duplicated.
    let bill = (await qbQuery(qb, `SELECT Id, DocNumber, TotalAmt, VendorRef FROM Bill WHERE DocNumber = '${docNumber}'`, "Bill"))[0];
    const vendorId = await vendorFor(sb, qb, { id: person.id, name: person.name ?? "", email: person.email ?? "" });
    // A timeslip moved to another person must not pick up the bill made for the first one.
    if (bill && String(bill.VendorRef?.value ?? "") !== String(vendorId)) {
      return fail(`QuickBooks already has bill ${docNumber} under another supplier. Delete it in QuickBooks, then create this bill again`);
    }
    if (!bill) {
      const res = await qbPost(qb, "bill", {
        VendorRef: { value: vendorId },
        TxnDate: slip.date,
        DueDate: payDateFor(slip.date),
        DocNumber: docNumber,
        GlobalTaxCalculation: "NotApplicable",
        PrivateNote: `${training ? `${trainingLabel(trainedName)}, t` : kind === "driver" ? "Driver t" : "Workshop t"}imeslip ${shortDate(slip.date, true)} (week ${weekLabel(weekStartOf(slip.date))})`,
        Line: lines.map((l) => ({
          Amount: l.amount, Description: l.description, DetailType: "AccountBasedExpenseLineDetail",
          AccountBasedExpenseLineDetail: { AccountRef: { value: String(accountId) } },
        })),
      });
      if (!res.ok || !res.data?.Bill?.Id) {
        const detail = res.data?.Fault?.Error?.[0]?.Message;
        return fail(`QuickBooks refused the bill${detail ? `: ${String(detail).slice(0, 120)}` : ` (${res.status})`}`);
      }
      bill = res.data.Bill;
    }
    await sb.from(table).update({
      quickbooks_bill_id: String(bill.Id), quickbooks_bill_number: bill.DocNumber ?? docNumber,
      quickbooks_bill_url: `https://app.qbo.intuit.com/app/bill?txnId=${bill.Id}`,
      quickbooks_bill_created_at: new Date().toISOString(), quickbooks_bill_amount: Number(bill.TotalAmt ?? total),
      quickbooks_bill_error: null, quickbooks_bill_claimed_at: null,
    }).eq("id", id);
    return { outcome: "created" };
  } catch (e) {
    return fail(e instanceof Error && e.message.startsWith("QuickBooks") ? e.message : (e instanceof Error && /supplier|person/.test(e.message) ? e.message : "Bill could not be created"));
  }
}

async function loadWeek(sb: any, weekStart: string) {
  const start = weekStartOf(weekStart), end = addDays(start, 6);
  const [d, m] = await Promise.all([
    sb.from("timeslips").select("id, driver_id, date, status, total_hours, mileage, van_allowance, total_pay, quickbooks_bill_id, is_training").gte("date", start).lte("date", end).limit(2000),
    sb.from("mechanic_timeslips").select("id, driver_id, date, status, total_hours, total_pay, quickbooks_bill_id").gte("date", start).lte("date", end).limit(2000),
  ]);
  if (d.error) throw d.error;
  if (m.error) throw m.error;
  const ids = [...new Set([...(d.data || []), ...(m.data || [])].map((s: any) => s.driver_id))];
  const { data: profiles } = ids.length ? await sb.from("profiles").select("id, name, email").in("id", ids) : { data: [] as any[] };
  const people = Object.fromEntries((profiles || []).map((p: any) => [p.id, { name: p.name, email: p.email }]));
  return { drivers: d.data || [], mechanics: m.data || [], summary: summarisePayroll(start, d.data || [], m.data || [], people) };
}

async function billWeek(sb: any, weekStart: string) {
  const { drivers, mechanics } = await loadWeek(sb, weekStart);
  const todo: { kind: Kind; id: string }[] = [
    ...drivers.filter((s: any) => s.status === "approved" && !s.quickbooks_bill_id).map((s: any) => ({ kind: "driver" as Kind, id: s.id })),
    ...mechanics.filter((s: any) => s.status === "approved" && !s.quickbooks_bill_id).map((s: any) => ({ kind: "mechanic" as Kind, id: s.id })),
  ];
  const counts: Record<BillOutcome, number> = { created: 0, exists: 0, skipped: 0, busy: 0, failed: 0 };
  let firstError: string | undefined;
  if (!todo.length) return { ...counts, total: 0 };
  const [{ data: settings }, qb] = await Promise.all([
    sb.from("payroll_settings").select("*").eq("id", 1).maybeSingle(), qbConnect(sb),
  ]);
  // One at a time: keeps within QuickBooks limits and stops the same supplier being created twice.
  const deadline = Date.now() + 110_000;
  let left = todo.length;
  for (const t of todo) {
    if (Date.now() > deadline) break;
    const r = await createBill(sb, qb, settings, t.kind, t.id);
    counts[r.outcome]++; left--;
    if (r.outcome === "failed" && !firstError) firstError = r.reason;
  }
  return { ...counts, total: todo.length, remaining: left, first_error: firstError };
}

async function sendSummary(sb: any, summary: PayrollSummary, number: string): Promise<"sent" | "sent_plain" | "failed" | "not_configured"> {
  const key = Deno.env.get("SENDZEN_API_KEY");
  const to = toWhatsAppNumber(number);
  if (!key || !to) return "not_configured";
  const post = async (payload: unknown) => {
    try {
      const r = await fetch("https://api.sendzen.io/v1/messages", {
        method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      await r.text();
      return r.ok;
    } catch (_e) { return false; }
  };
  const params = {
    pay_week: weekLabel(summary.week_start), pay_date: shortDate(summary.pay_date, true),
    pay_details: payDetailsLine(summary).slice(0, 850), amount_due: money(summary.grand_total),
  };
  // The approved template reaches the number at any time; the plain message only inside WhatsApp's 24-hour window.
  if (await post({
    to, from: WHATSAPP_FROM, type: "template",
    template: { name: "payroll_weekly_summary", lang_code: "en_GB", components: [{ type: "body", parameters: Object.entries(params).map(([k, v]) => ({ type: "text", parameter_name: k, text: v })) }] },
  })) return "sent";
  if (await post({ to, from: WHATSAPP_FROM, type: "text", text: { body: payrollWhatsAppText(summary) } })) return "sent_plain";
  return "failed";
}

async function recordRun(sb: any, summary: PayrollSummary, status: string, sentBy?: string) {
  const ok = status === "sent" || status === "sent_plain";
  await sb.from("payroll_runs").upsert({
    week_start: summary.week_start, pay_date: summary.pay_date, totals: summary.rows, grand_total: summary.grand_total,
    whatsapp_status: status, ...(ok ? { whatsapp_sent_at: new Date().toISOString() } : {}),
    ...(sentBy ? { sent_by: sentBy } : {}), updated_at: new Date().toISOString(),
  }, { onConflict: "week_start" });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const caller = await identifyCaller(req);
    if (!caller) return json({ error: "Unauthorized" }, 401);
    if (caller.kind === "user" && !caller.roles.includes("admin")) return json({ error: "Admins only" }, 403);
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
    const body = parsed.data;
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    if (body.action === "bill") {
      const [{ data: settings }, qb] = await Promise.all([
        sb.from("payroll_settings").select("*").eq("id", 1).maybeSingle(), qbConnect(sb),
      ]);
      return json(await createBill(sb, qb, settings, body.kind, body.id));
    }

    if (body.action === "bills_for_week") return json(await billWeek(sb, body.week_start));

    if (body.action === "accounts") {
      const qb = await qbConnect(sb);
      if (!qb) return json({ error: "QuickBooks is not connected" }, 409);
      const rows = await qbQuery(qb, "SELECT Id, Name, AccountType, FullyQualifiedName FROM Account WHERE AccountType IN ('Expense', 'Cost of Goods Sold') AND Active = true MAXRESULTS 500", "Account");
      return json({ accounts: rows.map((a: any) => ({ id: String(a.Id), name: a.FullyQualifiedName || a.Name, type: a.AccountType })).sort((a: any, b: any) => a.name.localeCompare(b.name)) });
    }

    if (body.action === "ensure_vendor") {
      const { data: person } = await sb.from("profiles").select("id, name, email").eq("id", body.user_id).maybeSingle();
      if (!person) return json({ ok: false, error: "Person not found" }, 404);
      const qb = await qbConnect(sb);
      if (!qb) return json({ ok: false, error: "QuickBooks is not connected" }, 409);
      try {
        await vendorFor(sb, qb, { id: person.id, name: person.name ?? "", email: person.email ?? "" });
        return json({ ok: true });
      } catch (_e) {
        return json({ ok: false, error: "The QuickBooks supplier could not be created" }, 502);
      }
    }

    if (body.action === "ensure_vendors") return json(await ensureVendors(sb));

    if (body.action === "vendor_status") {
      const { staff, missing } = await vendorStatus(sb);
      return json({ staff: staff.length, linked: staff.length - missing.length, missing: missing.map((p) => p.name || "Unnamed") });
    }

    if (body.action === "send_summary") {
      const { data: settings } = await sb.from("payroll_settings").select("whatsapp_number").eq("id", 1).maybeSingle();
      const { summary } = await loadWeek(sb, body.week_start);
      if (!summary.rows.length) return json({ error: "No approved timeslips in that week" }, 409);
      const status = await sendSummary(sb, summary, settings?.whatsapp_number || "");
      await recordRun(sb, summary, status, caller.userId);
      return json({ status, total: summary.grand_total, people: summary.rows.length });
    }

    // weekly: Monday 8am UK — finish any missing bills for the week paid today, then send the summary once.
    if (caller.kind === "user") return json({ error: "Scheduler only" }, 403);
    const now = new Date();
    const hour = Number(now.toLocaleString("en-GB", { timeZone: "Europe/London", hour: "2-digit", hour12: false }));
    const today = londonToday(now);
    if (!body.force && (hour !== 8 || weekStartOf(today) !== today)) return json({ skipped: "not Monday 8am UK" });
    const week = weekPaidOn(today);
    await sb.from("payroll_runs").upsert({ week_start: week, pay_date: payDateFor(week) }, { onConflict: "week_start", ignoreDuplicates: true });
    const { data: claim } = await sb.from("payroll_runs").update({ auto_attempted_at: now.toISOString() })
      .eq("week_start", week).is("auto_attempted_at", null).is("whatsapp_sent_at", null).select("week_start");
    if (!claim?.length) return json({ skipped: "already sent for this week" });
    const bills = await billWeek(sb, week);
    const { data: settings } = await sb.from("payroll_settings").select("whatsapp_number").eq("id", 1).maybeSingle();
    const { summary } = await loadWeek(sb, week);
    const status = summary.rows.length ? await sendSummary(sb, summary, settings?.whatsapp_number || "") : "nothing_to_pay";
    await recordRun(sb, summary, status);
    return json({ week, status, bills: { created: bills.created, failed: bills.failed } });
  } catch (_e) {
    console.error("payroll failed");
    return json({ error: "Payroll request failed" }, 500);
  }
});
