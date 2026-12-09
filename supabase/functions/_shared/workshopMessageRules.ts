// Rules for messages the workshop sends a customer about their bike.
// No imports, so Vitest (src/lib/workshopMessage.test.ts) checks the same rules the server uses.

export const WORKSHOP_MESSAGE_ROLES = ["admin", "mechanic", "cs_agent", "project_manager"] as const;
export const RECIPIENT_KINDS = ["customer", "sender", "receiver", "walkin"] as const;
export type RecipientKind = (typeof RECIPIENT_KINDS)[number];
export type MessageChannel = "whatsapp" | "email";
export const WORKSHOP_MESSAGE_MAX = 900;

export const RECIPIENT_LABELS: Record<RecipientKind, string> = {
  customer: "Booking account",
  sender: "Sender",
  receiver: "Buyer (receiver)",
  walkin: "Customer",
};

export const canSendWorkshopMessage = (roles: readonly string[]): boolean =>
  roles.some((r) => (WORKSHOP_MESSAGE_ROLES as readonly string[]).includes(r));

/** Why a message can't be sent, or null when it is fine. */
export function workshopMessageError(text: unknown): string | null {
  const t = typeof text === "string" ? text.trim() : "";
  if (!t) return "Write a message first";
  if (t.length > WORKSHOP_MESSAGE_MAX) return `Keep the message under ${WORKSHOP_MESSAGE_MAX} characters`;
  return null;
}

/** WhatsApp refuses line breaks and runs of spaces inside an approved message, so they become single spaces. */
export const toWhatsAppParam = (text: string): string => text.replace(/\s+/g, " ").trim();

/** A number WhatsApp can be tried on, as +44…, or "" when there is none. */
export function whatsAppNumber(phone: unknown): string {
  let d = String(phone ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = `44${d.slice(1)}`;
  return d.length >= 10 && d.length <= 15 ? `+${d}` : "";
}

export function validEmail(email: unknown): string {
  const e = String(email ?? "").trim();
  return /^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(e) ? e : "";
}

/**
 * The order channels are tried in: WhatsApp first when there is a usable number,
 * then email. "Email only" skips WhatsApp. Empty when there is no way to reach them.
 */
export function channelPlan(contact: { phone?: unknown; email?: unknown }, emailOnly = false): MessageChannel[] {
  const plan: MessageChannel[] = [];
  if (!emailOnly && whatsAppNumber(contact.phone)) plan.push("whatsapp");
  if (validEmail(contact.email)) plan.push("email");
  return plan;
}

export interface WorkshopContact { name: string; phone: string; email: string }

/** Who a message goes to. Bookings use the order's own sender/receiver snapshot; walk-ins use the inspection. */
export function resolveRecipient(
  kind: RecipientKind,
  src: { order?: any; inspection?: any; account?: any },
): WorkshopContact | null {
  const pick = (c: any): WorkshopContact | null =>
    c ? { name: String(c.name || c.company_name || "").trim(), phone: String(c.phone || "").trim(), email: String(c.email || "").trim() } : null;
  if (!src.order) {
    if (kind !== "walkin" || !src.inspection) return null;
    return pick({ name: src.inspection.customer_name, phone: src.inspection.customer_phone, email: src.inspection.customer_email });
  }
  if (kind === "sender") return pick(src.order.sender);
  if (kind === "receiver") return pick(src.order.receiver);
  if (kind === "customer") return pick(src.account);
  return null;
}

/** What staff are told after sending. */
export function outcomeText(o: { channel: MessageChannel; reason?: string | null; name?: string }): string {
  const who = o.name || "the customer";
  if (o.channel === "whatsapp") return `Sent to ${who} on WhatsApp`;
  if (o.reason === "no_number") return `No mobile number on file, so it was emailed to ${who}`;
  if (o.reason === "whatsapp_refused" || o.reason === "whatsapp_undelivered") return `WhatsApp couldn't reach this number, so it was emailed to ${who}`;
  return `Emailed to ${who}`;
}

/** How a workshop message is filed in the customer's support chat. One format, so replies can be traced back to it. */
export const workshopMirrorText = (staffName: string, text: string): string => `[Workshop: ${staffName}] ${text}`;
export const isWorkshopMirror = (text: unknown): boolean => String(text ?? "").startsWith("[Workshop: ");

export const WORKSHOP_REPLY_WINDOW_DAYS = 7;

/**
 * Does a customer's WhatsApp message belong on the bike's workshop thread?
 * Yes when they reply directly to a workshop message, or when the last thing we sent them
 * was a workshop message within the last week. Once anyone else has written to them since,
 * it is an ordinary customer service message.
 */
export function replyBelongsToWorkshop(o: {
  lastOutbound?: { text: unknown; at: string } | null;
  quotedText?: string | null;
  now?: Date;
}): boolean {
  if (o.quotedText) return isWorkshopMirror(o.quotedText);
  const last = o.lastOutbound;
  if (!last || !isWorkshopMirror(last.text)) return false;
  const age = (o.now ?? new Date()).getTime() - new Date(last.at).getTime();
  return age >= 0 && age <= WORKSHOP_REPLY_WINDOW_DAYS * 86_400_000;
}
