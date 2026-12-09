// Staff message a customer about a bike in the workshop: WhatsApp first, email if WhatsApp can't be used.
// Contact details are always read from the booking on the server; the browser never supplies a number or address.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { z } from "https://esm.sh/zod@3.23.8";
import { corsHeaders } from "../_shared/cors.ts";
import { identifyCaller } from "../_shared/staffAuth.ts";
import { canSendWorkshopMessage, channelPlan, RECIPIENT_KINDS, WORKSHOP_MESSAGE_MAX, workshopMessageError } from "../_shared/workshopMessageRules.ts";
import { loadWorkshopBike, sendWorkshopEmail, sendWorkshopWhatsApp } from "../_shared/workshopMessage.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const ReadBody = z.object({
  action: z.literal("markRead"),
  inspectionId: z.string().uuid().optional(),
  orderId: z.string().uuid().optional(),
}).refine((b) => !!b.inspectionId || !!b.orderId);

const Body = z.object({
  inspectionId: z.string().uuid().optional(),
  orderId: z.string().uuid().optional(),
  recipient: z.enum(RECIPIENT_KINDS),
  message: z.string().max(WORKSHOP_MESSAGE_MAX + 100),
  emailOnly: z.boolean().optional(),
}).refine((b) => !!b.inspectionId || !!b.orderId, { message: "inspectionId or orderId is required" });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const caller = await identifyCaller(req);
    if (!caller || caller.kind !== "user" || !caller.userId) return json({ error: "Unauthorized" }, 401);
    if (!canSendWorkshopMessage(caller.roles)) return json({ error: "You don't have access to message customers" }, 403);

    const raw = await req.json().catch(() => null);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Staff opened the bike's messages: its customer replies are now seen.
    if (raw?.action === "markRead") {
      const r = ReadBody.safeParse(raw);
      if (!r.success) return json({ error: "Invalid request" }, 400);
      let q = admin.from("workshop_messages").update({ read_at: new Date().toISOString() })
        .eq("direction", "in").is("read_at", null);
      q = r.data.orderId ? q.eq("order_id", r.data.orderId) : q.eq("inspection_id", r.data.inspectionId!);
      const { error } = await q;
      if (error) return json({ error: "Couldn't mark the replies as read" }, 500);
      return json({ ok: true });
    }

    const parsed = Body.safeParse(raw);
    if (!parsed.success) return json({ error: "Invalid request" }, 400);
    const { inspectionId, orderId, recipient, emailOnly } = parsed.data;
    const text = parsed.data.message.trim();
    const bad = workshopMessageError(text);
    if (bad) return json({ error: bad }, 400);

    const bike = await loadWorkshopBike(admin, { inspectionId, orderId }, recipient);
    if (!bike) return json({ error: "Bike not found" }, 404);
    const c = bike.contact;
    if (!c) return json({ error: "That person isn't on this booking" }, 400);
    const plan = channelPlan(c, emailOnly === true);
    if (!plan.length) return json({ error: emailOnly ? "There is no email address on file for this person" : "There is no mobile number or email address on file for this person" }, 400);
    if (bike.testAccount) return json({ ok: true, skipped: "test_account" });

    const { data: prof } = await admin.from("profiles").select("name").eq("id", caller.userId).maybeSingle();
    const staffName = String(prof?.name || "Workshop").trim();

    let channel: "whatsapp" | "email" | null = null;
    let providerId: string | null = null;
    let conversationId: string | null = null;
    let reason: string | null = plan[0] === "email" && !emailOnly ? "no_number" : null;
    for (const ch of plan) {
      if (ch === "whatsapp") {
        const r = await sendWorkshopWhatsApp(admin, { phone: c.phone, name: c.name, reference: bike.reference, text, staffName, orderId: bike.orderId });
        if (r.ok) { channel = "whatsapp"; providerId = r.providerId; conversationId = r.conversationId; break; }
        reason = "whatsapp_refused";
      } else if (await sendWorkshopEmail({ email: c.email, name: c.name, reference: bike.reference, bikeName: bike.bikeName, text })) {
        channel = "email";
        break;
      }
    }

    const { error: logError } = await admin.from("workshop_messages").insert({
      inspection_id: bike.inspectionId, order_id: bike.orderId,
      recipient_kind: recipient, recipient_name: c.name || null, body: text,
      channel: channel ?? plan[plan.length - 1], status: channel ? "sent" : "failed",
      fallback_reason: reason, provider_message_id: providerId, cs_conversation_id: conversationId,
      // Nothing to fall back to: mark it so a later "undelivered" report doesn't try.
      email_fallback_at: channel === "whatsapp" && !plan.includes("email") ? new Date().toISOString() : null,
      sent_by_id: caller.userId, sent_by_name: staffName,
    });
    if (logError) console.error("workshop message log failed");

    if (!channel) {
      return json({ error: reason === "whatsapp_refused" && !plan.includes("email")
        ? "WhatsApp couldn't reach this number and there is no email address on file"
        : "The message couldn't be sent. Please try again." }, 502);
    }
    return json({ ok: true, channel, reason, name: c.name, canFallBack: channel === "whatsapp" && plan.includes("email") });
  } catch (e) {
    console.error("workshop-message error:", e instanceof Error ? e.name : "unknown");
    return json({ error: "Something went wrong sending the message" }, 500);
  }
});
