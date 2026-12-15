// On-the-road actions for the in-house driver app. The leg-event function checks the driver, the route and the once-per-stop rule.
import { supabase } from "@/integrations/supabase/client";
import type { DriverStop } from "@/lib/driverApp/stops";

export interface LegResult { order_id: string; leg: "pickup" | "delivery"; status: string }

/** Marks each job at a stop "on the way"; the customer is sent the live link once per job per day. */
export async function markOnTheWay(stops: DriverStop[]): Promise<LegResult[]> {
  const legs = stops.filter((s) => s.orderId).map((s) => ({ order_id: s.orderId!, leg: s.type === "pickup" ? "pickup" : "delivery" }));
  if (!legs.length) return [];
  const { data, error } = await supabase.functions.invoke("leg-event", { body: { event: "on_the_way", legs } });
  if (error || !Array.isArray(data?.results)) throw new Error("Couldn't mark you on the way. Check your signal and tap Navigate again.");
  return data.results as LegResult[];
}
