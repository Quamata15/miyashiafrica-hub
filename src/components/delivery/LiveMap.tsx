// Small live map: pickup point, destination and the driver, framed together.
import { useEffect } from "react";
import { MapContainer, TileLayer, Marker, Polyline, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Point } from "@/lib/delivery";

const dot = (color: string, label: string) => L.divIcon({
  className: "",
  html: `<div style="background:${color};color:#fff;border:2px solid #fff;border-radius:9999px;width:28px;height:28px;display:flex;align-items:center;justify-content:center;font:700 13px system-ui;box-shadow:0 2px 6px rgba(0,0,0,.35)">${label}</div>`,
  iconSize: [28, 28], iconAnchor: [14, 14],
});
const ICONS = { pickup: dot("#ea580c", "R"), dest: dot("#16a34a", "L"), driver: dot("#2563eb", "🛵") };

function Fit({ pts }: { pts: [number, number][] }) {
  const map = useMap();
  const key = pts.map((p) => p.join(",")).join(";");
  useEffect(() => {
    if (pts.length === 1) map.setView(pts[0], 15);
    else if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 16 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

export default function LiveMap({ pickup, destination, driver, phase }: { pickup?: Point; destination?: Point; driver?: Point; phase?: string }) {
  const pts: [number, number][] = [];
  const add = (p: Point) => { if (p && Number.isFinite(p.lat)) pts.push([p.lat, p.lng]); };
  add(driver); add(phase === "to_dropoff" ? null : pickup); add(destination);
  if (!pts.length) return null;
  const line: [number, number][] = [];
  if (driver) line.push([driver.lat, driver.lng]);
  if (phase !== "to_dropoff" && pickup) line.push([pickup.lat, pickup.lng]);
  if (destination) line.push([destination.lat, destination.lng]);
  return (
    <div className="h-56 overflow-hidden rounded-xl border border-foreground/10">
      <MapContainer center={pts[0]} zoom={13} scrollWheelZoom={false} className="z-0 h-full w-full">
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <Fit pts={pts} />
        {pickup && phase !== "to_dropoff" && <Marker position={[pickup.lat, pickup.lng]} icon={ICONS.pickup} title="Retrait" />}
        {destination && <Marker position={[destination.lat, destination.lng]} icon={ICONS.dest} title="Livraison" />}
        {driver && <Marker position={[driver.lat, driver.lng]} icon={ICONS.driver} title="Livreur" />}
        {line.length > 1 && <Polyline positions={line} pathOptions={{ color: "#2563eb", weight: 3, opacity: 0.6, dashArray: "8 8" }} />}
      </MapContainer>
    </div>
  );
}
