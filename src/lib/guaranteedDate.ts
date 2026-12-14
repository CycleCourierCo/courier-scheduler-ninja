// Who may set a guaranteed date on a booking and what a valid one looks like.
// Mirrored by the cs_set_guaranteed_date / cs_clear_guaranteed_date database
// functions, which are the only way staff save or remove it.

export const GUARANTEED_DATE_ROLES = ["admin", "cs_agent"] as const;
export const MAX_GUARANTEED_AMOUNT = 10000;
export const GUARANTEED_VAT_RATE = 0.2;

export type GuaranteedPayer = "account" | "sender" | "receiver";
export type GuaranteedType = "delivery" | "collection" | "both";

export const canSetGuaranteedDate = (roles: readonly string[] | null | undefined): boolean =>
  !!roles && roles.some((r) => (GUARANTEED_DATE_ROLES as readonly string[]).includes(r));

export interface GuaranteedDateForm {
  payer: GuaranteedPayer;
  type: GuaranteedType;
  /** YYYY-MM-DD, or "" when not chosen */
  deliveryDate: string;
  /** YYYY-MM-DD, or "" when not chosen */
  collectionDate: string;
  /** What staff typed: the total including VAT */
  grossAmount: string;
}

/** Splits the typed VAT-inclusive total; null when it isn't a usable amount. */
export function splitGross(grossAmount: string): { gross: number; net: number; vat: number } | null {
  const text = grossAmount.trim();
  if (text === "" || !/^\d*\.?\d*$/.test(text)) return null;
  const gross = Number(text);
  if (Number.isNaN(gross) || gross < 0) return null;
  const net = Math.round((gross / (1 + GUARANTEED_VAT_RATE)) * 100) / 100;
  return { gross, net, vat: Math.round((gross - net) * 100) / 100 };
}

/** The first problem with the form in plain words, or null when it can be saved. */
export function guaranteedDateError(form: GuaranteedDateForm): string | null {
  const amount = splitGross(form.grossAmount);
  if (!amount || amount.net > MAX_GUARANTEED_AMOUNT) return "Enter a valid amount";
  if (form.type !== "collection" && !form.deliveryDate) return "Choose the guaranteed delivery date";
  if (form.type !== "delivery" && !form.collectionDate) return "Choose the guaranteed collection date";
  if (form.type === "both" && form.deliveryDate < form.collectionDate) {
    return "Delivery can't be before the collection date";
  }
  if (form.payer !== "account" && amount.net <= 0) {
    return "A standalone invoice needs an amount greater than £0";
  }
  return null;
}
