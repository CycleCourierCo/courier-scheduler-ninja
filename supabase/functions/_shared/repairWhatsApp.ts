// Sends the pre-approved repair templates (usable outside WhatsApp's 24-hour reply
// window) and mirrors them into the support inbox so staff can see what went out.
import { mirrorWhatsAppOutbound } from "./csMirror.ts";

const WHATSAPP_FROM = "441217980767";

export const toWhatsAppNumber = (phone: string): string => {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = `44${d.slice(1)}`;
  return d.length >= 8 ? `+${d}` : "";
};

export async function sendRepairTemplate(admin: any, opts: {
  template: "repair_offer" | "repair_invoice";
  phone: string;
  params: Record<string, string>;
  preview: string;
  orderId?: string | null;
  name?: string | null;
  /** Plain message tried if the template is refused (only delivers inside the 24-hour window). */
  fallbackText?: string;
}): Promise<"sent" | "sent_plain" | "failed" | "not_configured"> {
  const key = Deno.env.get("SENDZEN_API_KEY");
  const to = toWhatsAppNumber(opts.phone);
  if (!key || !to) return "not_configured";
  const post = (payload: unknown) => fetch("https://api.sendzen.io/v1/messages", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  let outcome: "sent" | "sent_plain" | "failed" = "failed";
  let respText = "";
  try {
    const res = await post({
      to, from: WHATSAPP_FROM, type: "template",
      template: {
        name: opts.template, lang_code: "en_GB",
        components: [{
          type: "body",
          parameters: Object.entries(opts.params).map(([k, v]) => ({ type: "text", parameter_name: k, text: String(v).slice(0, 900) })),
        }],
      },
    });
    respText = await res.text();
    if (res.ok) outcome = "sent";
    else {
      console.error(`${opts.template} WhatsApp template failed [${res.status}]`);
      if (opts.fallbackText) {
        const plain = await post({ to, from: WHATSAPP_FROM, type: "text", text: { body: opts.fallbackText } });
        respText = await plain.text();
        if (plain.ok) outcome = "sent_plain";
      }
    }
  } catch (_e) {
    console.error(`${opts.template} WhatsApp error`);
  }
  await mirrorWhatsAppOutbound(admin, {
    phone: to, ok: outcome !== "failed", respText: respText.slice(0, 500),
    orderId: opts.orderId ?? null, name: opts.name ?? null,
    text: `[Automated: ${opts.template.replace("_", " ")}] ${opts.preview}`,
  });
  return outcome;
}
