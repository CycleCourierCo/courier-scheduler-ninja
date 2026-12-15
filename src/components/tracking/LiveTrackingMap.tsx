// Live map on the customer tracking page: the van and the customer's own address, shown only after the postcode check.
import { useEffect, useRef, useState } from "react";
import { MapContainer, Marker, Polyline, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { decodePolyline } from "@/services/routeGenerationService";
import type { LiveView } from "@/services/trackingLiveService";

// Full class names, so the stylesheet keeps them.
const vanIcon = L.divIcon({ className: "", html: `<div class="driver-pin driver-pin-next" role="img" aria-label="Your driver"></div>`, iconSize: [44, 44], iconAnchor: [22, 22] });
const youIcon = L.divIcon({ className: "", html: `<div class="driver-pin driver-pin-done" role="img" aria-label="Your address">You</div>`, iconSize: [44, 44], iconAnchor: [22, 22] });

function Fit({ pts }: { pts: [number, number][] }) {
  const map = useMap();
  const key = pts.map((p) => p.join(",")).join("|");
  useEffect(() => { if (pts.length) map.fitBounds(pts, { padding: [36, 36], maxZoom: 15, animate: false }); }, [key, map]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export default function LiveTrackingMap({ map }: { map: NonNullable<LiveView["map"]> }) {
  const box = useRef<HTMLDivElement>(null);
  const [ink, setInk] = useState<string | null>(null);
  useEffect(() => { if (box.current) setInk(`hsl(${getComputedStyle(box.current).getPropertyValue("--primary").trim()})`); }, []);
  const line = map.polyline ? decodePolyline(map.polyline) : [];
  const stop: [number, number] = [map.stop.lat, map.stop.lon];
  const van: [number, number] | null = map.position ? [map.position.lat, map.position.lon] : null;
  return (
    <div ref={box} className="relative z-0 h-64 overflow-hidden" aria-label="Live map of your driver">
      <MapContainer center={stop} zoom={13} style={{ height: "100%", width: "100%" }}>
        <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <Fit pts={line.length > 1 ? line : van ? [stop, van] : [stop]} />
        {ink && line.length > 1 && <Polyline positions={line} pathOptions={{ color: ink, weight: 5, opacity: 0.85, dashArray: "2 10" }} />}
        {van && <Marker position={van} icon={vanIcon} />}
        <Marker position={stop} icon={youIcon} />
      </MapContainer>
    </div>
  );
}
