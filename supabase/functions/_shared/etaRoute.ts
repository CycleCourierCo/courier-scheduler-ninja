// Road routes and van positions behind live arrival times, shared by eta-link (a link to one stop) and
// tracking-live (the customer tracking page), so both give the same estimate.
import { stopCompletion, type Leg } from "./stopEta.ts";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/google_maps";
export const MAX_INTERMEDIATES = 25;
const uuidRe = /^[0-9a-f-]{36}$/i;
export type Pt = { lat: number; lon: number };

/** Road route origin → points (last point = destination). Returns polyline + per-leg times. */
export async function roadRoute(origin: Pt, points: Pt[]) {
  const key = Deno.env.get("LOVABLE_API_KEY"), gm = Deno.env.get("GOOGLE_MAPS_API_KEY");
  if (!key || !gm || !points.length) return null;
  const wp = (p: Pt) => ({ location: { latLng: { latitude: p.lat, longitude: p.lon } } });
  const pts = points.slice(0, MAX_INTERMEDIATES + 1);
  const r = await fetch(`${GATEWAY_URL}/routes/directions/v2:computeRoutes`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`, "X-Connection-Api-Key": gm, "Content-Type": "application/json",
      "X-Goog-FieldMask": "routes.polyline.encodedPolyline,routes.distanceMeters,routes.duration,routes.legs.duration,routes.legs.distanceMeters",
    },
    body: JSON.stringify({
      origin: wp(origin), destination: wp(pts[pts.length - 1]), intermediates: pts.slice(0, -1).map(wp),
      travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE",
    }),
  });
  if (!r.ok) { console.error("eta route failed", r.status); return null; }
  const route = (await r.json())?.routes?.[0];
  if (!route?.polyline?.encodedPolyline) return null;
  const secs = (d: unknown) => { const n = parseFloat(String(d ?? "0")); return Number.isFinite(n) ? n : 0; };
  const legs: Leg[] = (route.legs ?? []).map((l: any) => ({ seconds: secs(l.duration), meters: l.distanceMeters ?? 0 }));
  return { polyline: route.polyline.encodedPolyline as string, miles: (route.distanceMeters ?? 0) / 1609.344, seconds: secs(route.duration), legs };
}

export async function latestPosition(db: any, registration: string) {
  const { data } = await db.from("fleet_position_history").select("lat, lon, recorded_at")
    .eq("registration", registration).order("recorded_at", { ascending: false }).limit(1).maybeSingle();
  return data ? { lat: Number(data.lat), lon: Number(data.lon), at: data.recorded_at as string } : null;
}

/** Stop indexes whose order leg is finished (delivery → delivered, else collected). */
export async function completedStops(db: any, stops: { type: string; orderId: string | null }[]) {
  const ids = [...new Set(stops.map((s) => s.orderId).filter((x): x is string => !!x && uuidRe.test(x)))];
  const done = new Map<number, string>();
  if (!ids.length) return done;
  const { data } = await db.from("orders").select("id, order_collected, order_delivered").in("id", ids);
  const byId = new Map((data ?? []).map((o: any) => [o.id, o]));
  stops.forEach((s, i) => {
    const o: any = s.orderId ? byId.get(s.orderId) : null;
    const c = stopCompletion(s.type, o);
    if (c) done.set(i, c);
  });
  return done;
}

