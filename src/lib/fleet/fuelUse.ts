import { mpg } from "@/lib/wexInvoiceParser";

export type FuelUseState = "low" | "high" | "ok";

/**
 * Miles per gallon for a van over a period: miles driven divided by fuel bought.
 * Fewer than three fill-ups is too little to judge, so no figure is given.
 */
export function fuelUse(miles: number, litres: number, fills: number, range: { min: number; max: number }): { mpg: number; state: FuelUseState } | null {
  if (fills < 3) return null;
  const value = mpg(miles, litres);
  if (value == null) return null;
  const rounded = Math.round(value * 10) / 10;
  return { mpg: rounded, state: rounded < range.min ? "low" : rounded > range.max ? "high" : "ok" };
}
