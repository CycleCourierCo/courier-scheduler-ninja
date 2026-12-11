import { supabase } from "@/integrations/supabase/client";
import { geocodePostcodeAddress } from "@/utils/geocoding";
import { workDatesToSave, type WorkAddressForm } from "@/lib/workAddressEdit";

export type WorkAddressSide = "sender" | "receiver";

/** Saves the work address for one side of a booking (admin and customer service only). */
export async function saveWorkAddress(orderId: string, side: WorkAddressSide, form: WorkAddressForm): Promise<void> {
  let { lat, lon } = form;
  if (lat == null || lon == null) {
    // The planner needs a map position; a failed lookup still saves the address.
    try {
      const found = await geocodePostcodeAddress({ street: form.street, city: form.city, postcode: form.zipCode });
      lat = found?.lat ?? null;
      lon = found?.lon ?? null;
    } catch {
      lat = null;
      lon = null;
    }
  }
  const { error } = await (supabase as any).rpc("cs_update_work_address", {
    p_order_id: orderId,
    p_side: side,
    p_work_address: {
      street: form.street.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      zipCode: form.zipCode.trim().toUpperCase(),
      lat,
      lon,
    },
    p_work_dates: workDatesToSave(form.rows),
  });
  if (error) throw new Error(error.message || "The work address could not be saved");
}

export async function removeWorkAddress(orderId: string, side: WorkAddressSide): Promise<void> {
  const { error } = await (supabase as any).rpc("cs_update_work_address", {
    p_order_id: orderId,
    p_side: side,
    p_work_address: null,
    p_work_dates: null,
  });
  if (error) throw new Error(error.message || "The work address could not be removed");
}
