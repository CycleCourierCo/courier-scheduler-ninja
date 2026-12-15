import { supabase } from "@/integrations/supabase/client";
import { getOrCreateInspection } from "@/services/inspectionService";

export interface WorkshopMechanic { id: string; name: string }

/** Mechanics a bike can be given to, with who is clocked in right now. Staff only (checked in the database). */
export async function listWorkshopMechanics(): Promise<{ mechanics: WorkshopMechanic[]; onShift: number }> {
  const { data, error } = await (supabase.rpc as any)("inspection_mechanics");
  if (error) throw error;
  const rows = (data ?? []) as { id: string; name: string | null; on_shift: boolean }[];
  return {
    mechanics: rows.map((r) => ({ id: r.id, name: r.name || "Mechanic" })),
    onShift: rows.filter((r) => r.on_shift).length,
  };
}

/** Give bikes to a mechanic (null takes them back). A bike not yet inspected gets its inspection record first. */
export async function assignMechanic(bikes: any[], mechanicId: string | null): Promise<number> {
  let done = 0;
  for (const bike of bikes) {
    let inspectionId: string | undefined = bike.inspection?.id;
    if (!inspectionId && !bike.workshop_only) inspectionId = (await getOrCreateInspection(bike.id))?.id;
    if (!inspectionId) throw new Error("This bike has no inspection record yet");
    const { error } = await (supabase.rpc as any)("assign_inspection_mechanic", {
      p_inspection_id: inspectionId,
      p_mechanic_id: mechanicId,
    });
    if (error) throw error;
    done += 1;
  }
  return done;
}
