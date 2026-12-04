import { supabase } from "@/integrations/supabase/client";
import { decodePolyline } from "@/services/routeGenerationService";
import { DEPOT_LOCATION } from "@/constants/depot";
import type { Pt } from "@/lib/fleet/routeDeviation";

const MAX_STOPS_PER_REQUEST = 20;

/** Straight depot → stops → depot line, used when the road line is unavailable. */
export const straightRoute = (stops: Pt[]): Pt[] => {
  const depot = { lat: DEPOT_LOCATION.lat, lon: DEPOT_LOCATION.lon };
  return stops.length ? [depot, ...stops, depot] : [];
};

/** Road line the van will drive: depot → stops in order → depot. Throws when the road service fails. */
export async function fetchRoadPath(stops: Pt[]): Promise<Pt[]> {
  const depot = { lat: DEPOT_LOCATION.lat, lon: DEPOT_LOCATION.lon };
  const path: Pt[] = [];
  let origin = depot;
  for (let i = 0; i < stops.length; i += MAX_STOPS_PER_REQUEST) {
    const batch = stops.slice(i, i + MAX_STOPS_PER_REQUEST);
    const isFinal = i + MAX_STOPS_PER_REQUEST >= stops.length;
    const destination = isFinal ? depot : batch[batch.length - 1];
    const intermediates = isFinal ? batch : batch.slice(0, -1);
    const { data, error } = await supabase.functions.invoke("route-path", {
      body: { origin, stops: intermediates, destination },
    });
    if (error || typeof data?.encodedPolyline !== "string") throw error ?? new Error("No route returned");
    for (const [lat, lon] of decodePolyline(data.encodedPolyline)) path.push({ lat, lon });
    origin = destination;
  }
  return path;
}
