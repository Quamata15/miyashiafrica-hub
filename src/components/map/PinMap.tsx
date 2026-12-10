// Map where the user taps or drags a pin; the address is looked up from the point (OpenStreetMap, no key).
import { T } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { MapContainer, Marker, TileLayer, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Button } from "@/components/ui/button";
import { Crosshair, Loader2 } from "lucide-react";
import { reverseGeocode, type LatLng } from "@/lib/route";

const pin = L.divIcon({
  className: "",
  html: '<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;background:hsl(var(--primary));transform:rotate(-45deg);border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>',
  iconSize: [26, 26],
  iconAnchor: [13, 26],
});

// Lomé by default when nothing is known
const FALLBACK: LatLng = { lat: 6.1319, lng: 1.2228 };

function Clicks({ onPick }: { onPick: (p: LatLng) => void }) {
  useMapEvents({ click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

export default function PinMap({ start, onDone }: { start: LatLng | null; onDone: (p: LatLng, label: string | null) => void }) {
  const [p, setP] = useState<LatLng>(start ?? FALLBACK);
  const [label, setLabel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [map, setMap] = useState<L.Map | null>(null);

  const move = async (n: LatLng) => {
    setP(n); setBusy(true);
    setLabel(await reverseGeocode(n));
    setBusy(false);
  };
  const handlers = useMemo(() => ({ dragend: (e: L.LeafletEvent) => { const ll = (e.target as L.Marker).getLatLng(); move({ lat: ll.lat, lng: ll.lng }); } }), []);  

  const locate = () => navigator.geolocation?.getCurrentPosition((g) => {
    const n = { lat: g.coords.latitude, lng: g.coords.longitude };
    map?.setView([n.lat, n.lng], 16);
    move(n);
  });

  return (
    <div className="space-y-3">
      <div className="relative h-72 overflow-hidden rounded-lg border">
        <MapContainer center={[p.lat, p.lng]} zoom={start ? 16 : 13} className="h-full w-full" ref={setMap}>
          <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <Marker position={[p.lat, p.lng]} icon={pin} draggable eventHandlers={handlers} />
          <Clicks onPick={move} />
        </MapContainer>
        <Button type="button" size="icon" variant="secondary" className="absolute right-2 top-2 z-[500]" aria-label="Ma position" onClick={locate}><Crosshair className="h-4 w-4" /></Button>
      </div>
      <p className="min-h-5 text-sm text-muted-foreground">{busy ? <Loader2 className="inline h-4 w-4 animate-spin" /> : label ?? "Touchez la carte ou faites glisser le repère."}</p>
      <Button type="button" className="w-full" disabled={busy} onClick={() => onDone(p, label)}><T>Valider ce point</T></Button>
    </div>
  );
}
