/** Staff "Edit Bikes" rules; the save function cs_update_order_bikes enforces the same limits. */
export const MAX_STAFF_BIKES = 20;
export const MAX_BIKE_VALUE = 1_000_000;

export interface EditableBike {
  brand: string;
  model: string;
  type: string;
  value?: string;
}

/** Why a bike value can't be saved, or null when it is fine. Blank is allowed (value unknown). */
export const bikeValueError = (value: unknown): string | null => {
  const v = value == null ? "" : String(value).trim();
  if (v === "") return null;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(v)) return "Enter the value in pounds, e.g. 2000 or 1999.99";
  if (Number(v) > MAX_BIKE_VALUE) return "Value can't be more than £1,000,000";
  return null;
};

/** Total quantity typed by staff, kept between 1 and the staff limit; null when it isn't a whole number. */
export const parseBikeQuantity = (raw: string): number | null => {
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  if (n < 1 || n > MAX_STAFF_BIKES) return null;
  return n;
};

/** Bikes shown when the popup opens: older bookings hold only a quantity, so one row per bike is made up. */
export const bikesForEdit = (order: {
  bikes?: Array<Partial<EditableBike>> | null;
  bikeBrand?: string;
  bikeModel?: string;
  bikeType?: string;
  bikeQuantity?: number;
  bikeValue?: number;
}): EditableBike[] => {
  const clean = (v: unknown) => (v == null ? "" : String(v).trim());
  if (order.bikes && order.bikes.length) {
    return order.bikes.map((b) => ({
      ...b,
      brand: b.brand || "",
      model: b.model || "",
      type: b.type || "",
      value: clean(b.value),
    }));
  }
  const qty = Math.min(MAX_STAFF_BIKES, Math.max(1, order.bikeQuantity || 1));
  return Array.from({ length: qty }, (_, i) => ({
    brand: order.bikeBrand || "",
    model: order.bikeModel || "",
    type: order.bikeType || "",
    // The booking holds one value, so it stays on the first bike and the total is unchanged.
    value: i === 0 ? clean(order.bikeValue) : "",
  }));
};

/** Grow or shrink the list to the new quantity; new bikes start blank. */
export const resizeBikes = (bikes: EditableBike[], quantity: number): EditableBike[] =>
  quantity <= bikes.length
    ? bikes.slice(0, quantity)
    : [...bikes, ...Array.from({ length: quantity - bikes.length }, () => ({ brand: "", model: "", type: "", value: "" }))];

/** Bikes as saved: values trimmed, blank values left out. */
export const bikesToSave = (bikes: EditableBike[]): EditableBike[] =>
  bikes.map((b) => {
    const { value, ...rest } = b;
    const v = value == null ? "" : String(value).trim();
    return v ? { ...rest, value: v } : rest;
  });

/** A copy of one bike (details and value) placed straight after it; nothing changes at the staff limit. */
export const duplicateBike = (bikes: EditableBike[], index: number): EditableBike[] =>
  bikes.length >= MAX_STAFF_BIKES || !bikes[index]
    ? bikes
    : [...bikes.slice(0, index + 1), { ...bikes[index] }, ...bikes.slice(index + 1)];
