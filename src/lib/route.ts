// Road route inside the app (no external Maps app): OpenStreetMap routing (OSRM), French instructions,
// and address lookup when a place has no GPS point. Falls back to a straight line when the router is unreachable.
export type LatLng = { lat: number; lng: number };
export type RouteStep = { text: string; km: number; at: LatLng };
export type Route = { coords: [number, number][]; km: number; min: number; steps: RouteStep[]; exact: boolean };

const ROUTER = "https://router.project-osrm.org/route/v1/driving/";

export const valid = (p?: Partial<LatLng> | null): p is LatLng =>
  !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat!) <= 90 && Math.abs(p.lng!) <= 180;

/** Distance in km between two points (haversine). */
export function kmBetween(a: LatLng, b: LatLng) {
  const r = (x: number) => (x * Math.PI) / 180;
  const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const MOD: Record<string, string> = {
  left: "à gauche", right: "à droite", "slight left": "légèrement à gauche", "slight right": "légèrement à droite",
  "sharp left": "franchement à gauche", "sharp right": "franchement à droite", straight: "tout droit", uturn: "demi-tour",
};

type OsrmStep = { distance: number; name?: string; maneuver: { type: string; modifier?: string; location: [number, number]; exit?: number } };

/** French instruction for one routing step. */
export function instruction(s: OsrmStep): string {
  const on = s.name ? ` sur ${s.name}` : "";
  const m = s.maneuver.modifier ? MOD[s.maneuver.modifier] ?? "" : "";
  switch (s.maneuver.type) {
    case "depart": return `Partez${on}`;
    case "arrive": return "Vous êtes arrivé";
    case "roundabout": case "rotary": return `Au rond-point, prenez la ${s.maneuver.exit ?? 1}${s.maneuver.exit === 1 ? "re" : "e"} sortie${on}`;
    case "turn": case "end of road": case "fork": case "off ramp": case "on ramp":
      return m === "tout droit" ? `Continuez tout droit${on}` : m === "demi-tour" ? `Faites demi-tour${on}` : `Tournez ${m}${on}`;
    case "merge": return `Insérez-vous ${m}${on}`.replace("  ", " ");
    case "new name": case "continue": return `Continuez${m && m !== "tout droit" ? ` ${m}` : ""}${on}`;
    default: return `Continuez${on}`;
  }
}

/** Route through the points in order (origin, optional stop, destination). */
export async function fetchRoute(points: LatLng[], signal?: AbortSignal): Promise<Route> {
  const pts = points.filter(valid);
  const straight = (): Route => {
    let km = 0;
    for (let i = 1; i < pts.length; i++) km += kmBetween(pts[i - 1], pts[i]);
    return { coords: pts.map((p) => [p.lat, p.lng]), km: Math.round(km * 1.3 * 10) / 10, min: Math.max(2, Math.round((km * 1.3 / 25) * 60)), steps: [], exact: false };
  };
  if (pts.length < 2) return straight();
  try {
    const res = await fetch(`${ROUTER}${pts.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";")}?overview=full&geometries=geojson&steps=true`, { signal });
    if (!res.ok) return straight();
    const j = await res.json();
    const r = j?.routes?.[0];
    if (!r) return straight();
    const steps: RouteStep[] = (r.legs ?? []).flatMap((l: { steps: OsrmStep[] }) => l.steps)
      .filter((s: OsrmStep, i: number, all: OsrmStep[]) => s.maneuver.type !== "arrive" || i === all.length - 1)
      .map((s: OsrmStep) => ({ text: instruction(s), km: Math.round(s.distance / 100) / 10, at: { lat: s.maneuver.location[1], lng: s.maneuver.location[0] } }));
    return {
      coords: (r.geometry.coordinates as [number, number][]).map(([lng, lat]) => [lat, lng]),
      // the public router assumes a car: two-wheelers go a bit faster in town
      km: Math.round(r.distance / 100) / 10, min: Math.max(1, Math.round(r.duration / 60)), steps, exact: true,
    };
  } catch {
    return straight();
  }
}

const geoCache = new Map<string, LatLng | null>();
/** GPS point of an address typed by a user (OpenStreetMap search), cached. */
export async function geocode(address?: string | null): Promise<LatLng | null> {
  const q = (address ?? "").trim();
  if (q.length < 3) return null;
  if (geoCache.has(q)) return geoCache.get(q)!;
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=fr&q=${encodeURIComponent(q)}`);
    const j = res.ok ? await res.json() : [];
    const p = j?.[0] ? { lat: Number(j[0].lat), lng: Number(j[0].lon) } : null;
    geoCache.set(q, valid(p) ? p : null);
    return geoCache.get(q)!;
  } catch {
    return null;
  }
}

/** Index of the next step still ahead of the current position. */
export function nextStepIndex(steps: RouteStep[], me: LatLng | null) {
  if (!me || !steps.length) return 0;
  let best = 0, bestKm = Infinity;
  steps.forEach((s, i) => { const k = kmBetween(me, s.at); if (k < bestKm) { bestKm = k; best = i; } });
  // passed the closest maneuver (under 30 m): show the following one
  return bestKm < 0.03 ? Math.min(best + 1, steps.length - 1) : best;
}

export type Place = { label: string; lat: number; lng: number };
const placeCache = new Map<string, Place[]>();
let lastCall = 0;
/** Address suggestions from OpenStreetMap (no key). Spaced out to respect the public service (max 1 request per second). */
export async function searchPlaces(q: string, near?: LatLng | null, signal?: AbortSignal): Promise<Place[]> {
  const s = q.trim();
  if (s.length < 3) return [];
  const key = `${s}|${near ? `${near.lat.toFixed(1)},${near.lng.toFixed(1)}` : ""}`;
  if (placeCache.has(key)) return placeCache.get(key)!;
  const wait = lastCall + 1000 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  if (signal?.aborted) return [];
  lastCall = Date.now();
  const box = near ? `&viewbox=${near.lng - 0.5},${near.lat + 0.5},${near.lng + 0.5},${near.lat - 0.5}` : "";
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=fr&countrycodes=tg,bj,ci,sn,bf,gh,ne,ml,cm,ga,cg,cd,gn,ng${box}&q=${encodeURIComponent(s)}`, { signal });
    const j: { display_name: string; lat: string; lon: string }[] = res.ok ? await res.json() : [];
    const out = j.map((x) => ({ label: x.display_name.split(",").slice(0, 3).join(",").trim(), lat: Number(x.lat), lng: Number(x.lon) })).filter(valid);
    placeCache.set(key, out);
    return out;
  } catch {
    return [];
  }
}

/** Readable name of a GPS point (OpenStreetMap, no key). */
export async function reverseGeocode(p: LatLng): Promise<string | null> {
  const wait = lastCall + 1000 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=fr&lat=${p.lat}&lon=${p.lng}`);
    const j = res.ok ? await res.json() : null;
    return j?.display_name ? String(j.display_name).split(",").slice(0, 3).join(",").trim() : null;
  } catch {
    return null;
  }
}
