// Navigation inside MIYASHI (website and Android app): full-screen map, road route, next instruction,
// remaining distance and time, the position followed live. Nothing opens outside the platform.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Polyline, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { fetchRoute, geocode, kmBetween, nextStepIndex, valid, type LatLng, type Route } from "@/lib/route";
import { supabase } from "@/integrations/supabase/client";
import { mrpc } from "@/lib/mobility";
import { Button } from "@/components/ui/button";
import { ArrowUp, Crosshair, ListOrdered, Loader2, X } from "lucide-react";

const dot = (color: string, label: string, size = 30) => L.divIcon({
  className: "",
  html: `<div style="background:${color};color:#fff;border:3px solid #fff;border-radius:9999px;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;font:700 13px system-ui;box-shadow:0 2px 8px rgba(0,0,0,.4)">${label}</div>`,
  iconSize: [size, size], iconAnchor: [size / 2, size / 2],
});
const ICONS = { me: dot("#2563eb", "●", 26), stop: dot("#ea580c", "1"), dest: dot("#16a34a", "🏁") };

type Place = { point?: Partial<LatLng> | null; address?: string | null; label: string };

function Follow({ center, follow, fit, onDrag }: { center: LatLng | null; follow: boolean; fit: [number, number][]; onDrag: () => void }) {
  const map = useMap();
  useMapEvents({ dragstart: onDrag });
  const fitted = useRef(false);
  useEffect(() => {
    if (!fitted.current && fit.length > 1) { map.fitBounds(L.latLngBounds(fit), { padding: [40, 40], maxZoom: 16 }); fitted.current = true; }
  }, [fit, map]);
  useEffect(() => { if (follow && center) map.setView([center.lat, center.lng], Math.max(map.getZoom(), 16), { animate: true }); }, [center, follow, map]);
  return null;
}

export default function InAppNavigation({ open, onClose, destination, stop, deliveryId, tripId, title = "Itinéraire" }: {
  open: boolean; onClose: () => void; destination: Place; stop?: Place | null; deliveryId?: string; tripId?: string; title?: string;
}) {
  const [me, setMe] = useState<LatLng | null>(null);
  const [gpsErr, setGpsErr] = useState<string | null>(null);
  const [dest, setDest] = useState<LatLng | null>(null);
  const [via, setVia] = useState<LatLng | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [loading, setLoading] = useState(true);
  const [follow, setFollow] = useState(true);
  const [showSteps, setShowSteps] = useState(false);
  const routedFrom = useRef<LatLng | null>(null);
  const lastSent = useRef(0);

  // Places: GPS point when known, otherwise looked up from the address.
  useEffect(() => {
    if (!open) return;
    let stop_ = false;
    (async () => {
      // an approximate point (city centre) is only used when the address cannot be found
      const exact = (p?: Place["point"]) => (valid(p) && !(p as { approx?: boolean }).approx ? { lat: p.lat, lng: p.lng } : null);
      const loose = (p?: Place["point"]) => (valid(p) ? { lat: p.lat, lng: p.lng } : null);
      const d = exact(destination.point) ?? (await geocode(destination.address)) ?? loose(destination.point);
      const s = stop ? exact(stop.point) ?? (await geocode(stop.address)) ?? loose(stop.point) : null;
      if (!stop_) { setDest(d); setVia(s); }
    })();
    return () => { stop_ = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, destination.point?.lat, destination.point?.lng, destination.address, stop?.point?.lat, stop?.point?.lng, stop?.address]);

  // Live position (and shared with the course for the people following it).
  useEffect(() => {
    if (!open) return;
    if (!navigator.geolocation) { setGpsErr("La localisation n'est pas disponible sur cet appareil"); return; }
    const id = navigator.geolocation.watchPosition((p) => {
      const pos = { lat: p.coords.latitude, lng: p.coords.longitude };
      setMe(pos); setGpsErr(null);
      if (tripId && Date.now() - lastSent.current > 20000) {
        lastSent.current = Date.now();
        mrpc("update_mobility_location", { p_trip: tripId, p_lat: pos.lat, p_lng: pos.lng }).catch(() => undefined);
      } else if (deliveryId && Date.now() - lastSent.current > 20000) {
        lastSent.current = Date.now();
        const args = { p_delivery_id: deliveryId, p_lat: pos.lat, p_lng: pos.lng };
        if (!navigator.onLine) import("@/lib/outbox").then((o) => o.enqueue({ key: `loc:${deliveryId}`, label: "Position", fn: "update_driver_location", args })).catch(() => undefined);
        else supabase.rpc("update_driver_location", args).then(() => undefined);
      }
    }, () => setGpsErr("Autorisez la localisation pour suivre l'itinéraire"), { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [open, deliveryId, tripId]);

  // Route: computed once we know where we are, and again after 300 m off the last start point.
  const compute = useCallback(async (from: LatLng | null) => {
    if (!dest) return;
    setLoading(true);
    const pts = [from, via, dest].filter(valid) as LatLng[];
    const r = await fetchRoute(pts);
    routedFrom.current = from;
    setRoute(r); setLoading(false);
  }, [dest, via]);
  useEffect(() => {
    if (!open || !dest) return;
    if (!routedFrom.current || (me && kmBetween(routedFrom.current, me) > 0.3)) compute(me);
  }, [open, dest, me, compute]);
  useEffect(() => { if (!open) { routedFrom.current = null; setRoute(null); setFollow(true); setShowSteps(false); } }, [open]);

  const leftKm = useMemo(() => {
    if (!route || !me || !dest) return route?.km ?? null;
    // remaining = route length scaled by the part of the straight distance still to go
    const total = kmBetween(routedFrom.current ?? me, dest) || 1;
    return Math.max(0, Math.round(route.km * Math.min(1, kmBetween(me, dest) / total) * 10) / 10);
  }, [route, me, dest]);
  const leftMin = route && leftKm != null && route.km > 0 ? Math.max(1, Math.round(route.min * (leftKm / route.km))) : route?.min;
  const arrived = me && dest ? kmBetween(me, dest) < 0.05 : false;
  const idx = nextStepIndex(route?.steps ?? [], me);
  const next = route?.steps[idx];

  if (!open) return null;
  const fit = [me, via, dest].filter(valid).map((p) => [p!.lat, p!.lng] as [number, number]);
  return (
    <div className="fixed inset-0 z-[1000] flex flex-col bg-background" role="dialog" aria-modal="true" aria-label={title}>
      <div className="flex items-center gap-2 border-b bg-card px-3 py-2">
        <Button size="icon" variant="ghost" onClick={onClose} aria-label="Fermer l'itinéraire"><X className="h-5 w-5" /></Button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{stop ? `${stop.label} puis ${destination.label}` : destination.label}</p>
          <p className="text-xs text-muted-foreground">
            {loading ? "Calcul de l'itinéraire…" : leftKm != null ? `${leftKm} km · environ ${leftMin} min${route && !route.exact ? " (à vol d'oiseau)" : ""}` : "Destination introuvable"}
          </p>
        </div>
      </div>

      {(next || arrived) && (
        <div className="flex items-center gap-3 bg-primary px-4 py-3 text-primary-foreground">
          <ArrowUp className="h-7 w-7 shrink-0" />
          <div className="min-w-0"><p className="font-semibold leading-tight">{arrived ? "Vous êtes arrivé" : next!.text}</p>{!arrived && next!.km > 0 && <p className="text-xs opacity-90">puis {next!.km} km</p>}</div>
        </div>
      )}
      {gpsErr && <p className="bg-amber-500/15 px-4 py-2 text-sm">{gpsErr}</p>}

      <div className="relative flex-1">
        {dest || me ? (
          <MapContainer center={[(me ?? dest)!.lat, (me ?? dest)!.lng]} zoom={14} className="z-0 h-full w-full" zoomControl={false}>
            <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <Follow center={me} follow={follow} fit={fit} onDrag={() => setFollow(false)} />
            {route && route.coords.length > 1 && <Polyline positions={route.coords} pathOptions={{ color: "#2563eb", weight: 6, opacity: 0.8, dashArray: route.exact ? undefined : "8 10" }} />}
            {via && <Marker position={[via.lat, via.lng]} icon={ICONS.stop} title={stop?.label} />}
            {dest && <Marker position={[dest.lat, dest.lng]} icon={ICONS.dest} title={destination.label} />}
            {me && <Marker position={[me.lat, me.lng]} icon={ICONS.me} title="Vous" />}
          </MapContainer>
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" />Recherche de la position…</div>
        )}
        <div className="absolute bottom-4 right-3 z-[500] flex flex-col gap-2">
          {route && route.steps.length > 0 && <Button size="icon" variant="secondary" className="shadow-lg" onClick={() => setShowSteps((v) => !v)} aria-label="Liste des étapes"><ListOrdered className="h-5 w-5" /></Button>}
          <Button size="icon" variant={follow ? "default" : "secondary"} className="shadow-lg" onClick={() => setFollow(true)} aria-label="Me suivre"><Crosshair className="h-5 w-5" /></Button>
        </div>
        {showSteps && route && (
          <ol className="absolute inset-x-0 bottom-0 z-[600] max-h-[45%] space-y-1 overflow-y-auto rounded-t-2xl border-t bg-card p-4 text-sm shadow-2xl">
            {route.steps.map((s, i) => (
              <li key={i} className={`flex justify-between gap-3 ${i === idx ? "font-semibold text-primary" : i < idx ? "text-muted-foreground line-through" : ""}`}>
                <span>{s.text}</span><span className="shrink-0 text-xs text-muted-foreground">{s.km > 0 ? `${s.km} km` : ""}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
