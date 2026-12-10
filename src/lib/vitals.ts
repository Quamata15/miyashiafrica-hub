// Lot 16 · Web Vitals mesurés chez les vrais visiteurs (1 visite sur 4), envoyés à la base MIYASHI quand
// la page est quittée. Aucun outil externe, aucune donnée personnelle (ni identifiant, ni adresse IP stockée).
type Metric = { name: "LCP" | "CLS" | "INP" | "FCP" | "TTFB"; value: number };

const LIMITS: Record<Metric["name"], [number, number]> = { LCP: [2500, 4000], CLS: [0.1, 0.25], INP: [200, 500], FCP: [1800, 3000], TTFB: [800, 1800] };
export const rate = (name: Metric["name"], v: number) => (v <= LIMITS[name][0] ? "good" : v <= LIMITS[name][1] ? "needs-improvement" : "poor");

export function startWebVitals(sample = 0.25) {
  if (typeof window === "undefined" || !("PerformanceObserver" in window) || Math.random() > sample) return;
  const m: Partial<Record<Metric["name"], number>> = {};
  const obs = (type: string, cb: (e: PerformanceEntry) => void, opts: Record<string, unknown> = {}) => {
    try { new PerformanceObserver((l) => l.getEntries().forEach(cb)).observe({ type, buffered: true, ...opts } as PerformanceObserverInit); } catch { /* not supported */ }
  };
  obs("largest-contentful-paint", (e) => { m.LCP = e.startTime; });
  obs("paint", (e) => { if (e.name === "first-contentful-paint") m.FCP = e.startTime; });
  let cls = 0;
  obs("layout-shift", (e) => { const s = e as PerformanceEntry & { value: number; hadRecentInput: boolean }; if (!s.hadRecentInput) { cls += s.value; m.CLS = cls; } });
  obs("event", (e) => { const d = (e as PerformanceEntry).duration; if (d > (m.INP ?? 0)) m.INP = d; }, { durationThreshold: 40 });
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (nav) m.TTFB = nav.responseStart;

  let sent = false;
  const send = (force = false) => {
    if (sent || (!force && document.visibilityState !== "hidden")) return;
    sent = true;
    const metrics = (Object.keys(m) as Metric["name"][]).map((name) => ({ name, value: Math.round(m[name]! * 1000) / 1000, rating: rate(name, m[name]!) }));
    if (!metrics.length) return;
    const conn = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection?.effectiveType;
    const body = JSON.stringify({ p_metrics: metrics, p_path: location.pathname, p_connection: conn ?? null, p_device: matchMedia("(max-width: 768px)").matches ? "mobile" : "desktop", p_release: import.meta.env.VITE_RELEASE ?? "web" });
    const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    // keepalive: the request survives the page being closed
    fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/rpc/log_web_vitals`, {
      method: "POST", keepalive: true, body, headers: { "Content-Type": "application/json", apikey: key },
    }).catch(() => undefined);
  };
  addEventListener("visibilitychange", () => send());
  addEventListener("pagehide", () => send(true));
}
