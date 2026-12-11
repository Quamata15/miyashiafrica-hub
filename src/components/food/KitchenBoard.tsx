// Live order board for the counter and the kitchen: new orders ring, one tap to accept with a time, then "in the kitchen", "ready",
// and the hand-over (customer's pick-up code, courier's agent code, or served at the table). Refreshes every 10 seconds.
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Bell, BellOff, CalendarDays, Check, ChefHat, Clock, Loader2, Pause, Play, Timer, X } from "lucide-react";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { frpc, minutesFrom, modeLabel, type FoodOrder } from "@/lib/food";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { T, useT } from "@/lib/i18n";
import { useSync } from "@/lib/sync";

type KOrder = FoodOrder & { customer: string | null; courier: { status: string; name: string | null } | null };
type Board = { now: string; is_open: boolean; paused: boolean; prep_now: number; busy: boolean; orders: KOrder[];
  done_today: { id: string; ref: string; status: string; mode: string; subtotal: number; table_label: string | null; completed_at: string }[];
  bookings_today: { id: string; ref: string; at: string; party: number; status: string; table_label: string | null; name: string | null; occasion: string | null }[] };

function beep() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx(); const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = "triangle"; o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0.25, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.9);
    o.start(); o.stop(ctx.currentTime + 0.9); o.onended = () => ctx.close();
  } catch { /* no audio */ }
}

export default function KitchenBoard({ placeId, big, onChange }: { placeId: string; big?: boolean; onChange?: () => void }) {
  const { t: trUi } = useT();
  const [b, setB] = useState<Board | null>(null);
  const [sound, setSound] = useState(true);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await frpc<Board>("food_kitchen", { p_place: placeId });
      const fresh = r.orders.filter((o) => o.status === "placed").map((o) => o.id);
      if (seen.current && sound && fresh.some((id) => !seen.current!.has(id))) { beep(); if ("vibrate" in navigator) navigator.vibrate?.(300); }
      seen.current = new Set(fresh);
      setB(r);
    } catch (e) { toast.error(errMsg(e)); }
  }, [placeId, sound]);
  useSync(() => load());
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);

  const run = async (fn: string, args: Record<string, unknown>, ok?: string) => {
    try {
      const r = await frpc<{ success?: boolean; error?: string }>(fn, args);
      if (r && r.success === false) { toast.error(r.error ?? trUi("Refusé")); return; }
      if (ok) toast.success(ok);
      load(); onChange?.();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const order = (o: KOrder, action: string, extra: Record<string, unknown> = {}, ok?: string) => run("food_update_order", { p_order: o.id, p_action: action, ...extra }, ok);

  if (!b) return <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  const cols: { key: string; title: string; list: KOrder[] }[] = [
    { key: "new", title: "Nouvelles", list: b.orders.filter((o) => o.status === "placed") },
    { key: "cook", title: "En cuisine", list: b.orders.filter((o) => o.status === "accepted" || o.status === "preparing") },
    { key: "ready", title: "Prêtes", list: b.orders.filter((o) => o.status === "ready") },
    { key: "road", title: "En route / à encaisser", list: b.orders.filter((o) => o.status === "delivering" || (o.payment_status === "due" && o.status === "completed")) },
  ];
  const txt = big ? "text-base" : "text-sm";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-2 text-sm">
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${b.paused ? "bg-rose-700 text-white" : b.is_open ? "bg-emerald-700 text-white" : "bg-muted"}`}>
          {trUi(b.paused ? "Commandes en pause" : b.is_open ? "Ouvert" : "Fermé")}</span>
        <span className="flex items-center gap-1 text-xs text-muted-foreground"><Timer className="h-3.5 w-3.5" />{trUi("Préparation")} ~{b.prep_now} min</span>
        <div className="ml-auto flex flex-wrap gap-1">
          <Button size="sm" variant={b.paused ? "default" : "outline"} onClick={() => run("food_set_service", { p_place: placeId, p_paused: !b.paused }, trUi(b.paused ? "Commandes reprises" : "Commandes en pause"))}>
            {b.paused ? <Play className="mr-1 h-4 w-4" /> : <Pause className="mr-1 h-4 w-4" />}<T>{b.paused ? "Reprendre" : "Pause"}</T></Button>
          {[15, 30].map((m) => <Button key={m} size="sm" variant="outline" onClick={() => run("food_set_service", { p_place: placeId, p_busy_minutes: m }, `${trUi("Affluence : +")}${m} min ${trUi("pendant 2 h")}`)}>+{m} min</Button>)}
          {b.busy && <Button size="sm" variant="ghost" onClick={() => run("food_set_service", { p_place: placeId, p_busy_minutes: 0 }, trUi("Temps normal"))}><T>{"Temps normal"}</T></Button>}
          <Button size="sm" variant="ghost" onClick={() => setSound((s) => !s)} aria-pressed={sound} aria-label={trUi("Sonnerie")}>{sound ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}</Button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {cols.map((c) => (
          <section key={c.key} className="rounded-2xl bg-muted/50 p-2" aria-label={trUi(c.title)}>
            <h3 className="mb-2 flex items-center justify-between px-1 font-semibold"><T>{c.title}</T><span className="rounded-full bg-background px-2 text-xs">{c.list.length}</span></h3>
            <div className="space-y-2">
              {c.list.length === 0 && <p className="px-1 py-4 text-center text-xs text-muted-foreground">—</p>}
              {c.list.map((o) => {
                const age = -(minutesFrom(o.created_at) ?? 0);
                const eta = minutesFrom(o.eta);
                const late = eta != null && eta < 0 && ["accepted", "preparing"].includes(o.status);
                return (
                  <article key={o.id} className={`rounded-xl border bg-card p-2 ${txt} ${o.status === "placed" ? "border-amber-400 shadow-md" : ""} ${late ? "border-rose-500" : ""}`}>
                    <header className="flex items-start justify-between gap-1">
                      <p className="font-bold">{o.mode === "sur_place" ? `🍽️ ${trUi("Table")} ${o.table_label ?? "?"}` : o.mode === "emporter" ? `🥡 ${trUi("À emporter")}` : `🛵 ${trUi("Livraison")}`}</p>
                      <span className="text-xs text-muted-foreground">{o.ref.slice(-5)}</span>
                    </header>
                    <p className="text-xs text-muted-foreground">{o.customer ?? trUi("Client")} · {trUi("il y a")} {age} min
                      {o.scheduled_for && <b className="text-foreground"> · {trUi("pour")} {new Date(o.scheduled_for).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</b>}</p>
                    <ul className="my-1 space-y-0.5">
                      {o.items.map((l, i) => <li key={i}><b>{l.qty}×</b> {l.name}{l.options.length > 0 && <span className="text-muted-foreground"> · {l.options.map((x) => x.label).join(", ")}</span>}{l.note && <span className="block text-xs italic text-rose-700">⚠ {l.note}</span>}</li>)}
                    </ul>
                    {o.note && <p className="text-xs italic">« {o.note} »</p>}
                    <p className="text-xs">{fcfa(o.subtotal)} · <b className={o.payment_status === "due" ? "text-amber-700" : "text-emerald-700"}>{trUi(o.payment_status === "due" ? "addition à régler dans l'app" : "payé dans l'app")}</b></p>
                    {eta != null && ["accepted", "preparing"].includes(o.status) && <p className={`flex items-center gap-1 text-xs ${late ? "font-semibold text-rose-600" : "text-muted-foreground"}`}><Clock className="h-3 w-3" />{late ? `${trUi("En retard de")} ${-eta} min` : `${trUi("Prêt dans")} ${eta} min`}</p>}
                    {o.mode === "livraison" && o.courier && <p className="text-xs">🛵 {o.courier.name ?? trUi("Livreur")} · {trUi(o.courier.status === "picked_up" ? "en route" : o.courier.status === "accepted" ? "arrive" : "recherche")}</p>}
                    {o.mode === "livraison" && !o.courier && o.status !== "placed" && <p className="text-xs text-muted-foreground"><T>{"Livreur demandé"}</T></p>}

                    <div className="mt-2 flex flex-wrap gap-1">
                      {o.status === "placed" && <>
                        <Button size="sm" onClick={() => order(o, "accept", {}, trUi("Commande acceptée"))}><Check className="mr-1 h-4 w-4" /><T>{"Accepter"}</T></Button>
                        <select aria-label={trUi("Accepter avec un temps")} className="h-9 rounded-md border bg-background px-1 text-xs" value="" onChange={(e) => e.target.value && order(o, "accept", { p_minutes: Number(e.target.value) }, trUi("Commande acceptée"))}>
                          <option value="">{trUi("Temps…")}</option>{[10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} min</option>)}</select>
                        <Button size="sm" variant="ghost" onClick={() => { const why = window.prompt(trUi("Motif du refus (rupture, fermeture…)")); if (why !== null) order(o, "reject", { p_reason: why }, trUi("Refusée : le client est remboursé")); }}><X className="h-4 w-4" /><span className="sr-only"><T>{"Refuser"}</T></span></Button>
                      </>}
                      {o.status === "accepted" && <Button size="sm" variant="outline" onClick={() => order(o, "preparing")}><ChefHat className="mr-1 h-4 w-4" /><T>{"En cuisine"}</T></Button>}
                      {["accepted", "preparing"].includes(o.status) && <Button size="sm" onClick={() => order(o, "ready", {}, trUi("Le client est prévenu"))}><T>{"Prête"}</T></Button>}
                      {o.mode === "sur_place" && ["accepted", "preparing", "ready"].includes(o.status) && o.payment_status !== "due" &&
                        <Button size="sm" variant="outline" onClick={() => order(o, "complete", {}, trUi("Commande terminée"))}><T>{"Servie, terminer"}</T></Button>}
                      {o.mode === "emporter" && ["accepted", "preparing", "ready"].includes(o.status) && <div className="flex w-full gap-1">
                        <Input inputMode="numeric" maxLength={4} placeholder={trUi("Code client")} className="h-9" value={codes[o.id] ?? ""} onChange={(e) => setCodes({ ...codes, [o.id]: e.target.value.replace(/\D/g, "") })} aria-label={trUi("Code de retrait du client")} />
                        <Button size="sm" disabled={(codes[o.id] ?? "").length !== 4} onClick={() => run("food_collect", { p_order: o.id, p_code: codes[o.id] }, trUi("Remise validée, vous êtes payé"))}><T>{"Remettre"}</T></Button></div>}
                      {o.mode === "livraison" && o.courier?.status === "accepted" && <div className="flex w-full gap-1">
                        <Input placeholder={trUi("Code agent du livreur")} className="h-9" value={codes[o.id] ?? ""} onChange={(e) => setCodes({ ...codes, [o.id]: e.target.value.toUpperCase() })} aria-label={trUi("Code agent du livreur")} />
                        <Button size="sm" disabled={(codes[o.id] ?? "").length < 4} onClick={() => run("food_handover", { p_order: o.id, p_agent_code: codes[o.id] }, trUi("Repas remis au livreur"))}><T>{"Remettre"}</T></Button></div>}
                      {["accepted", "preparing", "ready"].includes(o.status) && <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => { const why = window.prompt(trUi("Motif de l'annulation (le client est remboursé)")); if (why) order(o, "cancel", { p_reason: why }, trUi("Annulée : le client est remboursé")); }}><T>{"Annuler"}</T></Button>}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <section className="rounded-2xl border bg-card p-3 text-sm">
          <h3 className="mb-1 flex items-center gap-1 font-semibold"><CalendarDays className="h-4 w-4" /><T>{"Réservations du jour"}</T></h3>
          {b.bookings_today.length === 0 ? <p className="text-xs text-muted-foreground">—</p> : b.bookings_today.map((r) =>
            <p key={r.id} className="text-xs">{new Date(r.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · <b>{r.name ?? "?"}</b> · {r.party} {trUi("pers.")}{r.table_label ? ` · ${trUi("table")} ${r.table_label}` : ""}{r.occasion ? ` · ${r.occasion}` : ""} · {trUi(r.status === "seated" ? "installé" : r.status === "confirmed" ? "confirmée" : "à confirmer")}</p>)}
        </section>
        <section className="rounded-2xl border bg-card p-3 text-sm">
          <h3 className="mb-1 font-semibold"><T>{"Terminées aujourd'hui"}</T> ({b.done_today.filter((d) => d.status === "completed").length})</h3>
          <p className="text-xs text-muted-foreground">{fcfa(b.done_today.filter((d) => d.status === "completed").reduce((s, d) => s + Number(d.subtotal), 0))} · {b.done_today.filter((d) => d.status !== "completed").length} {trUi("annulée(s)")}</p>
          <div className="mt-1 max-h-32 overflow-y-auto text-xs">{b.done_today.slice(0, 30).map((d) => <p key={d.id}>{d.ref.slice(-5)} · {trUi(modeLabel(d.mode))}{d.table_label ? ` ${d.table_label}` : ""} · {fcfa(d.subtotal)} · {trUi(d.status === "completed" ? "✓" : "annulée")}</p>)}</div>
        </section>
      </div>
    </div>
  );
}
