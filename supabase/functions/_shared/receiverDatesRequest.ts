// Asks the receiver (or the ferry partner on outbound ferry jobs) for delivery
// dates through send-email, the same message the app sends from every other path.
import { ferryPartnerFor, ferryRegionOf, niDirectionOf } from "./northernIreland.ts";

export async function requestReceiverDates(o: any): Promise<boolean> {
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  if (!o?.id || !o.receiver?.email) return false;
  const out = niDirectionOf(o) === "outbound";
  const partner = ferryPartnerFor(o);
  const res = await fetch(`${url}/functions/v1/send-email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, apikey: key },
    body: JSON.stringify({
      to: out ? partner.email : o.receiver.email,
      name: out ? partner.displayName : (o.receiver.name || "Receiver"),
      orderId: o.id,
      baseUrl: "https://booking.cyclecourierco.com",
      emailType: "receiver",
      item: { name: `${o.bike_brand || ""} ${o.bike_model || ""}`.trim() || "Bicycle", quantity: 1, price: 0 },
      trackingNumber: o.tracking_number,
      niDirection: out ? "outbound" : undefined,
      ferryRegion: ferryRegionOf(o) || undefined,
      niReceiver: out ? { name: o.receiver?.name, email: o.receiver?.email, phone: o.receiver?.phone, address: o.receiver?.address } : undefined,
    }),
  });
  await res.text().catch(() => "");
  return res.ok;
}
