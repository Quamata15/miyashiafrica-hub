// Live sync bus. The database sends a tiny signal ({t: table}) on the account's private channel each time something
// concerning it changes, and on the public « catalog » channel when products, dishes or listings change.
// RealtimeSync turns these into a window event; screens listen with useSync() (or for free through useRpc).
import { useEffect, useRef } from "react";

export type SyncScope = "user" | "catalog";
export type SyncDetail = { t: string; scope: SyncScope };
const EVENT = "miyashi:sync";

export function emitSync(detail: SyncDetail) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<SyncDetail>(EVENT, { detail }));
}

export function onSync(cb: (d: SyncDetail) => void) {
  const h = (e: Event) => cb((e as CustomEvent<SyncDetail>).detail);
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}

/**
 * Calls `reload` when a live signal arrives (grouped: at most once per `wait` ms). Screens hidden in a background
 * tab catch up when they come back. `tables` limits the signals to some tables; `scope` "any" also follows the catalogue.
 */
export function useSync(reload: () => unknown, opts: { tables?: string[]; scope?: SyncScope | "any"; wait?: number; enabled?: boolean } = {}) {
  const cb = useRef(reload);
  cb.current = reload;
  const { tables, scope = "user", wait = 900, enabled = true } = opts;
  const key = tables?.join(",") ?? "";
  useEffect(() => {
    if (!enabled) return;
    const only = key ? key.split(",") : null;
    let timer = 0; let missed = false;
    const run = () => { if (document.visibilityState === "hidden") { missed = true; return; } cb.current(); };
    const off = onSync((d) => {
      if (scope !== "any" && d.scope !== scope) return;
      if (only && !only.includes(d.t)) return;
      window.clearTimeout(timer); timer = window.setTimeout(run, wait);
    });
    const onVisible = () => { if (document.visibilityState === "visible" && missed) { missed = false; cb.current(); } };
    document.addEventListener("visibilitychange", onVisible);
    return () => { off(); window.clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [key, scope, wait, enabled]);
}
