// Pay on delivery: the driver calls this number and needs a confirmed yes before handing the bike over.
// We never take money. Mirrored by cs_set_pay_on_delivery, the only way staff change it on a booking.
export const PAY_ON_DELIVERY_ROLES = ["admin", "cs_agent"] as const;
export const canSetPayOnDelivery = (roles: readonly string[] | null | undefined) =>
  !!roles && roles.some((r) => (PAY_ON_DELIVERY_ROLES as readonly string[]).includes(r));

/** The first problem in plain words, or null when it can be saved. Ticking it makes the phone number required. */
export function payOnDeliveryError(needed: boolean, phone: string | null | undefined): string | null {
  if (!needed) return null;
  const p = (phone ?? "").trim();
  if (!p || p.replace(/\D/g, "").length < 7) return "Enter the phone number the driver should call";
  if (p.length > 30) return "That phone number is too long";
  return null;
}
