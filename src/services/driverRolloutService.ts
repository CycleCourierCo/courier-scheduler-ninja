// Admin switch-over list for the in-house driver app.
import { supabase } from "@/integrations/supabase/client";
import type { RolloutDriver } from "@/lib/driverApp/rollout";

export async function listRollout(): Promise<RolloutDriver[]> {
  const { data, error } = await (supabase as any).rpc("driver_app_rollout");
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as RolloutDriver[];
}

/** Switches one driver on or off. The database refuses a driver who shares a Shipday number. */
export async function setDriverApp(driverId: string, on: boolean): Promise<void> {
  const { data, error } = await (supabase as any).from("profiles").update({ uses_inhouse_app: on }).eq("id", driverId).select("uses_inhouse_app").maybeSingle();
  if (error) throw new Error(/Shipday number/i.test(error.message ?? "") ? error.message : "The switch didn't save. Try again.");
  if (data?.uses_inhouse_app !== on) throw new Error("The switch didn't save. Only admins can change it.");
}
