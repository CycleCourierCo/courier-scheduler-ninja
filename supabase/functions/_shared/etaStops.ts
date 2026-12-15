// Planned stops behind an ETA link, shared by eta-link (reading a link) and leg-event (creating one),
// so a link's stop number always points at the same stop.
import { plannedStops } from "./stopEta.ts";

/** Planned stops for a saved route on a date (timeslip snapshot first, else the saved route). */
export async function routeStops(db: any, savedRouteId: string, date: string) {
  const { data: ts } = await db.from("timeslips").select("planned_snapshot, driver_id")
    .eq("saved_route_id", savedRouteId).eq("date", date).limit(1).maybeSingle();
  let raw: any[] | null = Array.isArray(ts?.planned_snapshot?.stops) ? ts.planned_snapshot.stops : null;
  if (!raw) {
    const { data: sr } = await db.from("saved_routes").select("job_data").eq("id", savedRouteId).maybeSingle();
    raw = Array.isArray(sr?.job_data) ? sr.job_data : [];
  }
  const stops = plannedStops(raw);
  let driverFirst: string | null = null;
  if (ts?.driver_id) {
    const { data: p } = await db.from("profiles").select("name").eq("id", ts.driver_id).maybeSingle();
    driverFirst = (p?.name ?? "").trim().split(/\s+/)[0] || null;
  }
  return { stops, driverFirst };
}

/** Latest position sent by the phone of the driver assigned to this route (shared only while on shift). */
export async function driverPhonePosition(db: any, savedRouteId: string, date: string) {
  const { data: a } = await db.from("saved_route_assignments").select("driver_id")
    .eq("saved_route_id", savedRouteId).eq("route_date", date).not("driver_id", "is", null).limit(1).maybeSingle();
  if (!a?.driver_id) return null;
  const { data } = await db.from("driver_positions").select("lat, lng, recorded_at")
    .eq("driver_id", a.driver_id).order("recorded_at", { ascending: false }).limit(1).maybeSingle();
  return data ? { lat: Number(data.lat), lon: Number(data.lng), at: data.recorded_at as string } : null;
}
