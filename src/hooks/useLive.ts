// Live updates (#36): Supabase Realtime on a table, with a slow polling fallback when the socket is down
// (weak networks). `onChange` should reload the data; it is called at most every 800 ms.
import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { pollMs } from "@/lib/net";

export function useLive(table: string, filter: string | null, onChange: () => void, fallbackMs = 60000) {
  const cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => {
    if (filter === null) return;
    let timer = 0; let connected = false;
    const fire = () => { window.clearTimeout(timer); timer = window.setTimeout(() => cb.current(), 800); };
    const channel = supabase.channel(`live:${table}:${filter || "all"}:${Math.random().toString(36).slice(2, 7)}`)
      .on("postgres_changes", { event: "*", schema: "public", table, ...(filter ? { filter } : {}) }, fire)
      .subscribe((status) => { connected = status === "SUBSCRIBED"; });
    const poll = window.setInterval(() => { if (!connected && document.visibilityState === "visible") cb.current(); }, pollMs(fallbackMs));
    const onVisible = () => { if (document.visibilityState === "visible") cb.current(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearTimeout(timer); window.clearInterval(poll); document.removeEventListener("visibilitychange", onVisible); supabase.removeChannel(channel); };
  }, [table, filter, fallbackMs]);
}
