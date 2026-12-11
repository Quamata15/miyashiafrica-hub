// Loads a page's code before the click (on hover, focus or when the phone is idle), so moving
// between pages feels instant even on a slow mobile network.
const PAGES: [string, () => Promise<unknown>][] = [
  ["/dashboard", () => import("@/pages/Dashboard")],
  ["/marketplace", () => import("@/pages/Marketplace")],
  ["/marche", () => import("@/pages/Market")],
  ["/messages", () => import("@/pages/Messages")],
  ["/wallet", () => import("@/pages/Wallet")],
  ["/services", () => import("@/pages/Services")],
  ["/freelance", () => import("@/pages/Freelance")],
  ["/expeditions", () => import("@/pages/MyParcels")],
  ["/expedier", () => import("@/pages/Ship")],
  ["/transport", () => import("@/pages/Transport")],
  ["/immobilier", () => import("@/pages/RealEstate")],
  ["/restaurants", () => import("@/pages/Restaurants")],
  ["/favorites", () => import("@/pages/Favorites")],
  ["/profile", () => import("@/pages/Profile")],
  ["/settings", () => import("@/pages/Settings")],
  ["/create", () => import("@/pages/Create")],
  ["/disputes", () => import("@/pages/Disputes")],
  ["/feed", () => import("@/pages/Feed")],
  ["/help", () => import("@/pages/HelpCenter")],
  ["/product/", () => import("@/pages/ProductDetail")],
  ["/service/", () => import("@/pages/ServiceDetail")],
];

const done = new Set<string>();

/** Starts downloading the page behind a link. Safe to call many times. */
export function prefetch(href: string) {
  const path = href.split("?")[0];
  const hit = PAGES.find(([p]) => (p.endsWith("/") ? path.startsWith(p) : path === p));
  if (!hit || done.has(hit[0])) return;
  // Respect data-saver mode on phones.
  const conn = (navigator as { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return;
  // No network: nothing to download (a failed download would be mistaken for an outdated version).
  if (!navigator.onLine) return;
  done.add(hit[0]);
  hit[1]().catch(() => done.delete(hit[0]));
}

/** Warms the most used pages once the screen is idle. */
export function prefetchWhenIdle(paths: string[]) {
  const run = () => paths.forEach(prefetch);
  const w = window as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 4000 }); else window.setTimeout(run, 2500);
}
