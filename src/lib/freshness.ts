// After a new version is published, a phone can keep running the copy of the app stored by the
// service worker for a while (the new one installs in the background). A link opened during that
// time (a parcel QR code, a notification) may then point to a page the old copy does not know,
// and shows "404". This detects the stale copy and reloads the latest version from the network.

const TRIED = "miyashi-fresh-reload";

const entryOf = (html: string) => html.match(/<script[^>]*type="module"[^>]*src="([^"]+)"/)?.[1] ?? null;

/** True when the server has a newer build than the one running in this tab. */
export async function isStale(): Promise<boolean> {
  const current = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute("src");
  if (!current || current.startsWith("/src/")) return false; // dev server
  const res = await fetch(`/index.html?fresh=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) return false;
  const latest = entryOf(await res.text());
  return !!latest && latest !== current;
}

/** Drops the stored copy of the app and reloads the latest one. Tries once per page and session. */
export async function reloadLatest(): Promise<void> {
  try { if (sessionStorage.getItem(TRIED) === location.pathname) return; sessionStorage.setItem(TRIED, location.pathname); } catch { /* private mode */ }
  try {
    if (window.caches) for (const k of await caches.keys()) if (k.includes("precache")) await caches.delete(k);
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) ?? [];
    await Promise.all(regs.map((r) => r.unregister()));
  } catch { /* reload anyway */ }
  location.reload();
}

/** Reloads the latest version if this tab runs an old one. Resolves false when nothing was stale. */
export async function recoverIfStale(): Promise<boolean> {
  try {
    if (!(await isStale())) return false;
    await reloadLatest();
    return true;
  } catch { return false; }
}
