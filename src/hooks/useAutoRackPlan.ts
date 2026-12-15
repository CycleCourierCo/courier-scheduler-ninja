import { useEffect } from "react";
import { planRack } from "@/lib/driverApp/racks";
import type { LoadItem } from "@/lib/driverApp/load";
import { setSlots } from "@/services/driverYardService";

/** Suggests rack spaces for bikes that have none yet; spaces already chosen are never moved. */
export function useAutoRackPlan(assignment: string | undefined, load: LoadItem[], signedOff: boolean, refetch: () => void) {
  const todo = load.filter((i) => !i.planned).map((i) => i.id).join(",");
  useEffect(() => {
    if (!assignment || !todo || signedOff) return;
    setSlots(assignment, planRack(load), true).then(refetch).catch(() => { /* the next refresh tries again */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignment, todo, signedOff]);
}
