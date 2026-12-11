// Listens once for the whole app: the account's private channel (orders, deliveries, wallet, restaurant, properties…)
// and the public catalogue channel. Each signal refreshes the open screen (useSync, useRpc) and the cached queries.
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { emitSync, type SyncScope } from "@/lib/sync";

export default function RealtimeSync() {
  const { user } = useAuth();
  const uid = user?.id;
  const qc = useQueryClient();

  useEffect(() => {
    let timer = 0;
    const handle = (scope: SyncScope) => ({ payload }: { payload?: { t?: string } }) => {
      const t = payload?.t ?? "";
      emitSync({ t, scope });
      if (scope === "user") { window.clearTimeout(timer); timer = window.setTimeout(() => qc.invalidateQueries(), 700); }
    };
    const channels = [supabase.channel("catalog").on("broadcast", { event: "sync" }, handle("catalog")).subscribe()];
    let cancelled = false;
    if (uid) {
      (async () => {
        await supabase.realtime.setAuth();
        if (cancelled) return;
        channels.push(supabase.channel(`user:${uid}`, { config: { private: true } })
          .on("broadcast", { event: "sync" }, handle("user"))
          .subscribe());
      })();
    }
    return () => { cancelled = true; window.clearTimeout(timer); channels.forEach((c) => supabase.removeChannel(c)); };
  }, [uid, qc]);

  return null;
}
