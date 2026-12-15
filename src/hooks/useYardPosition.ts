import { useEffect, useState } from "react";
import type { Position } from "@/lib/driverApp/yard";

/** Watches the phone's position while `on`. `error` is "denied" when location is switched off for the app. */
export function useYardPosition(on: boolean): { pos: Position | null; error: "denied" | "unavailable" | null } {
  const [pos, setPos] = useState<Position | null>(null);
  const [error, setError] = useState<"denied" | "unavailable" | null>(null);
  useEffect(() => {
    if (!on) return;
    if (!("geolocation" in navigator)) { setError("unavailable"); return; }
    const id = navigator.geolocation.watchPosition(
      (p) => { setPos({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }); setError(null); },
      (e) => setError(e.code === 1 ? "denied" : "unavailable"),
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 20_000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [on]);
  return { pos, error };
}
