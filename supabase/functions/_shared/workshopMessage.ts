// Sending for workshop-to-customer messages: WhatsApp first, email when WhatsApp can't reach the number.
// Used by workshop-message (staff send) and cs-inbound-whatsapp (WhatsApp later reports it undelivered).
import { Resend } from "https://esm.sh/resend@2.0.0";
import { trackResend, trackedFetch } from "./integrationLog.ts";
import { mirrorWhatsAppOutbound, waProviderId } from "./csMirror.ts";
import { type RecipientKind, type WorkshopContact, resolveRecipient, toWhatsAppParam, validEmail, whatsAppNumber } from "./workshopMessageRules.ts";

const WHATSAPP_FROM = "441217980767";
const FROM = "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>";
const REPLY_TO = "Info@cyclecourierco.com";
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface WorkshopBike {
  inspectionId: string | null;
  orderId: string | null;
  reference: string;
  bikeName: string;
  testAccount: boolean;
  contact: WorkshopContact | null;
}

/** Loads the bike and the chosen person's details from the booking (or the walk-in inspection). */
export async function loadWorkshopBike(admin: any, ids: { inspectionId?: string | null; orderId?: string | null }, kind: RecipientKind): Promise<WorkshopBike | null> {
  let inspection: any = null;
  if (ids.inspectionId) {
    const { data } = await admin.from("bicycle_inspections")
      .select("id, order_id, reference, bike_brand, bike_model, customer_name, customer_email, customer_phone")
      .eq("id", ids.inspectionId).maybeSingle();
    if (!data) return null;
    inspection = data;
  }
  const orderId = inspection?.order_id ?? ids.orderId ?? null;
  let order: any = null;
  let account: any = null;
  if (orderId) {
    const { data } = await admin.from("orders")
      .select("id, tracking_number, bike_brand, bike_model, user_id, sender, receiver").eq("id", orderId).maybeSingle();
    if (!data) return null;
    order = data;
    if (order.user_id) {
      const { data: prof } = await admin.from("profiles")
        .select("name, company_name, email, phone, is_test_account").eq("id", order.user_id).maybeSingle();
      account = prof;
    }
  }
  if (!order && !inspection) return null;
  return {
    inspectionId: inspection?.id ?? null,
    orderId: order?.id ?? null,
    reference: String(order?.tracking_number || inspection?.reference || "your bike"),
    bikeName: `${order?.bike_brand || inspection?.bike_brand || ""} ${order?.bike_model || inspection?.bike_model || ""}`.trim() || "your bike",
    testAccount: account?.is_test_account === true,
    contact: resolveRecipient(kind, { order, inspection, account }),
  };
}

/** Approved template first (works any time); a plain message if that is refused (only inside WhatsApp's 24-hour window). */
export async function sendWorkshopWhatsApp(admin: any, o: { phone: string; name: string; reference: string; text: string; staffName: string; orderId: string | null }): Promise<{ ok: boolean; providerId: string | null }> {
  const key = Deno.env.get("SENDZEN_API_KEY");
  const to = whatsAppNumber(o.phone);
  if (!key || !to) return { ok: false, providerId: null };
  const post = (payload: unknown) => trackedFetch("whatsapp", "workshop message", "https://api.sendzen.io/v1/messages", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  let ok = false;
  let respText = "";
  const customerText = `Message from the Cycle Courier Co. workshop:\n\n${o.text}`;
  try {
    const params = { customer_name: o.name.split(/\s+/)[0] || "there", reference: o.reference, message: toWhatsAppParam(customerText) };
    const res = await post({
      to, from: WHATSAPP_FROM, type: "template",
      template: {
        name: "booking_service_update", lang_code: "en_GB",
        components: [{ type: "body", parameters: Object.entries(params).map(([k, v]) => ({ type: "text", parameter_name: k, text: v })) }],
      },
    });
    respText = await res.text();
    ok = res.ok;
    if (!ok) {
      console.error(`workshop message template refused [${res.status}]`);
      const plain = await post({ to, from: WHATSAPP_FROM, type: "text", text: { body: customerText } });
      respText = await plain.text();
      ok = plain.ok;
    }
  } catch (_e) {
    console.error("workshop message WhatsApp error");
  }
  await mirrorWhatsAppOutbound(admin, {
    phone: to, ok, respText: respText.slice(0, 500), orderId: o.orderId, name: o.name || null,
    text: `[Workshop: ${o.staffName}] ${o.text}`,
  });
  return { ok, providerId: ok ? waProviderId(respText) : null };
}

export async function sendWorkshopEmail(o: { email: string; name: string; reference: string; bikeName: string; text: string }): Promise<boolean> {
  const key = Deno.env.get("RESEND_API_KEY");
  const to = validEmail(o.email);
  if (!key || !to) return false;
  try {
    const resend = trackResend(new Resend(key), "workshop message");
    const first = o.name.split(/\s+/)[0] || "there";
    const html = `<p>Hi ${esc(first)},</p>
<p>This is a message from the Cycle Courier Co. workshop about ${esc(o.bikeName)} (${esc(o.reference)}):</p>
<p style="white-space:pre-line">${esc(o.text)}</p>
<p>Just reply to this email if you have any questions.</p>`;
    const { error } = await resend.emails.send({
      from: FROM, reply_to: REPLY_TO, to: [to],
      subject: `A message from our workshop about ${o.bikeName} (${o.reference})`,
      html,
    } as any);
    if (error) { console.error("workshop message email refused"); return false; }
    return true;
  } catch (_e) {
    console.error("workshop message email error");
    return false;
  }
}

/**
 * WhatsApp reported a workshop message as undelivered (for example the number isn't on WhatsApp):
 * email it instead, once. Claims the row first so a repeated report can't send two emails.
 */
export async function emailFallbackForUndelivered(admin: any, providerMessageId: string): Promise<void> {
  try {
    if (!providerMessageId) return;
    const { data: rows } = await admin.from("workshop_messages")
      .update({ email_fallback_at: new Date().toISOString(), fallback_reason: "whatsapp_undelivered" })
      .eq("provider_message_id", providerMessageId).eq("channel", "whatsapp").is("email_fallback_at", null)
      .select("id, inspection_id, order_id, recipient_kind, body");
    for (const row of rows || []) {
      const bike = await loadWorkshopBike(admin, { inspectionId: row.inspection_id, orderId: row.order_id }, row.recipient_kind);
      const c = bike?.contact;
      const sent = !!bike && !!c && !bike.testAccount &&
        await sendWorkshopEmail({ email: c.email, name: c.name, reference: bike.reference, bikeName: bike.bikeName, text: row.body });
      await admin.from("workshop_messages").update(sent ? { channel: "email", status: "sent" } : { status: "failed" }).eq("id", row.id);
    }
  } catch (_e) {
    console.error("workshop message email fallback failed");
  }
}
