// 05 Route map: numbered pins in running order, the driver's own position, and a card for the next stop.
import { useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, Polyline, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed, Navigation } from "lucide-react";
import type { DriverStop } from "@/lib/driverApp/stops";
import { navigateUrl } from "@/lib/driverApp/stops";
import { groupFinished, placeLine, slotWindow, stopTags } from "@/lib/driverApp/road";
import type { Position } from "@/lib/driverApp/yard";
import { Chip } from "./parts";
import type { NumberedGroup } from "./StopList";

const pin = (n: number, state: "todo" | "next" | "done" | "ebike") =>
  L.divIcon({ className: "", html: `<div class="driver-pin driver-pin-${state}">${n}</div>`, iconSize: [44, 44], iconAnchor: [22, 22] });
const meIcon = L.divIcon({ className: "", html: `<div class="driver-me-dot"></div>`, iconSize: [20, 20], iconAnchor: [10, 10] });

/** Hands the map to the parent so its buttons can move it. */
function MapHandle({ onMap }: { onMap: (m: L.Map) => void }) {
  const map = useMap();
  useEffect(() => { onMap(map); }, [map, onMap]);
  return null;
}

export function RouteMap({ groups, nextIndex, proofSaved, pos, left, onNavigate, onOpen }: {
  groups: NumberedGroup[]; nextIndex: number; proofSaved: (s: DriverStop) => boolean; pos: Position | null; left: number;
  onNavigate: (g: NumberedGroup) => void; onOpen: (s: DriverStop) => void;
}) {
  const [map, setMap] = useState<L.Map | null>(null);
  const placed = useMemo(() => groups.filter((g) => g.stops[0].lat != null && g.stops[0].lon != null), [groups]);
  const points = placed.map((g) => [Number(g.stops[0].lat), Number(g.stops[0].lon)] as [number, number]);
  const key = points.map((p) => p.join(",")).join("|");
  useEffect(() => {
    if (map && points.length) map.fitBounds(points, { padding: [50, 50], maxZoom: 14 });
  }, [map, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = nextIndex >= 0 ? groups[nextIndex] : null;
  const first = next?.stops[0];
  const firstDoneCount = placed.findIndex((g) => !groupFinished(g, proofSaved));
  const split = firstDoneCount === -1 ? points.length : firstDoneCount;

  return (
    <div className="relative z-0 h-[calc(100dvh-15rem)] min-h-[26rem] overflow-hidden rounded-2xl border">
      <MapContainer center={points[0] ?? [52.469, -1.8758]} zoom={10} style={{ height: "100%", width: "100%" }} zoomControl={false}>
        <MapHandle onMap={setMap} />
        <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {split > 0 && <Polyline positions={points.slice(0, split + 1)} pathOptions={{ className: "stroke-muted-foreground", weight: 5, opacity: 0.6 }} />}
        {points.length - split > 1 && <Polyline positions={points.slice(split)} pathOptions={{ className: "stroke-primary", weight: 6, opacity: 0.9 }} />}
        {placed.map((g) => {
          const done = groupFinished(g, proofSaved);
          const state = done ? "done" : next?.number === g.number ? "next" : g.stops.some((s) => s.ebike) ? "ebike" : "todo";
          return (
            <Marker key={g.number} position={[Number(g.stops[0].lat), Number(g.stops[0].lon)]} icon={pin(g.number, state)}
              alt={`Stop ${g.number}`} eventHandlers={{ click: () => onOpen(g.stops[0]) }} />
          );
        })}
        {pos && <Marker position={[pos.lat, pos.lng]} icon={meIcon} alt="You are here" interactive={false} />}
      </MapContainer>

      <div className="absolute inset-x-3 top-3 z-[1000] rounded-xl bg-card px-4 py-2 shadow-md">
        <p className="text-lg font-extrabold">{left} stop{left === 1 ? "" : "s"} left</p>
      </div>
      <button type="button" aria-label="Show where I am" disabled={!pos}
        onClick={() => pos && map?.setView([pos.lat, pos.lng], 14)}
        className="absolute right-3 top-20 z-[1000] flex h-14 w-14 items-center justify-center rounded-xl bg-card text-driver-me shadow-md disabled:opacity-50">
        <LocateFixed className="h-6 w-6" aria-hidden />
      </button>

      {next && first && (
        <section aria-label="Next stop" className="absolute inset-x-3 bottom-3 z-[1000] rounded-2xl bg-card p-4 shadow-lg">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary font-mono text-lg font-extrabold text-primary-foreground">{next.number}</span>
            <div className="min-w-0 flex-1">
              <span className="flex flex-wrap gap-1.5">{stopTags(first).map((t) => <Chip key={t.key} tone={t.tone}>{t.label}</Chip>)}
                {next.stops.length > 1 && <Chip tone="plain">{next.stops.length} jobs here</Chip>}</span>
              <p className="mt-1 text-xl font-extrabold leading-tight">{first.contactName || "Customer"}</p>
              <p className="text-sm text-muted-foreground">{first.address || placeLine(first)}</p>
            </div>
          </div>
          {(slotWindow(first.slotStart) || first.estimatedTime) && (
            <p className="mt-3 flex flex-wrap justify-between gap-x-4 rounded-lg bg-muted px-3 py-2 font-mono text-base">
              {slotWindow(first.slotStart) && <span>Slot <span className="font-extrabold">{slotWindow(first.slotStart)}</span></span>}
              {first.estimatedTime && <span>ETA <span className="font-extrabold">{first.estimatedTime}</span></span>}
            </p>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <a href={navigateUrl(first)} target="_blank" rel="noreferrer" onClick={() => onNavigate(next)}
              className="flex h-14 items-center justify-center gap-2 rounded-xl bg-primary text-lg font-extrabold text-primary-foreground">
              <Navigation className="h-5 w-5" aria-hidden />Navigate
            </a>
            <button type="button" onClick={() => onOpen(first)} className="h-14 rounded-xl bg-secondary text-lg font-extrabold text-foreground">Open job</button>
          </div>
        </section>
      )}
    </div>
  );
}
