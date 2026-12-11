// « Mes livreurs »: a shop or a restaurant never delivers itself; it builds a team of couriers registered on MIYASHI
// (Livreur space) who join with its team code, and hands them its deliveries. Couriers see the teams they deliver for.
import { useState } from "react";
import { Link } from "react-router-dom";
import { Bike, Copy, RefreshCw, Star, UserMinus, Users, Truck, KeyRound, ShieldCheck, LogOut } from "lucide-react";
import PageShell from "@/components/layout/PageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useRpc, attempt, fcfa } from "@/components/spaces/kit";
import { T } from "@/lib/i18n";
import { toast } from "sonner";

type Courier = { courier_id: string; name: string | null; photo_url: string | null; vehicle: string | null; available: boolean; rating: number | null; deliveries: number; active: number; joined_at: string };
type Team = { owner_id: string; name: string; joined_at: string };
type Waiting = { id: string; ref: string; distance_km: number; price: number; address: string | null; created_at: string; driver_id: string | null; driver_name: string | null };
type Data = { can_own: boolean; is_courier: boolean; code: string | null; couriers: Courier[]; teams: Team[]; waiting: Waiting[] };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (fn: string, args?: Record<string, unknown>) => (supabase.rpc as any)(fn, args ?? {});

export default function CourierTeam() {
  const { user } = useAuth();
  const { data, loading, reload } = useRpc<Data>("courier_team");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const makeCode = async (rotate: boolean) => {
    setBusy(true);
    if (await attempt(() => rpc("courier_team_code", { p_rotate: rotate }), rotate ? "Nouveau code créé : l'ancien ne marche plus" : "Code d'équipe créé")) await reload();
    setBusy(false);
  };
  const join = async () => {
    setBusy(true);
    const { data: r, error } = await rpc("courier_join", { p_code: code.trim() });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(`Vous livrez désormais pour ${(r as { owner?: string })?.owner ?? "cette équipe"}`);
    setCode(""); reload();
  };
  const remove = async (owner: string, courier: string, msg: string) => {
    if (await attempt(() => rpc("courier_team_remove", { p_owner: owner, p_courier: courier }), msg)) reload();
  };
  const assign = async (delivery: string, courier: string | null) => {
    if (await attempt(() => rpc("assign_house_courier", { p_delivery: delivery, p_courier: courier }), courier ? "Course confiée : votre livreur doit l'accepter" : "Course rendue aux livreurs disponibles")) reload();
  };

  return (
    <PageShell title="Mes livreurs" description="Qui vend ne livre pas : confiez vos livraisons à votre propre équipe de livreurs inscrits sur MIYASHI.">
      <div className="mb-4 flex items-start gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
        <p><T>{"Une boutique ou un restaurant ne peut pas être livreur : la preuve de remise du livreur libère votre paiement. Vos livreurs ont leur propre compte avec l'espace Livreur, et ne peuvent donc pas vendre. Le code de remise, le suivi en direct et le paiement dans l'app restent les mêmes."}</T></p>
      </div>

      {loading && !data ? <div className="h-40 animate-pulse rounded-2xl bg-muted" /> : !data ? null : (
        <div className="grid gap-4">
          {data.can_own && (
            <section aria-labelledby="team-code" className="rounded-2xl border bg-card p-4">
              <h2 id="team-code" className="mb-1 flex items-center gap-2 font-display text-lg font-bold"><KeyRound className="h-5 w-5 text-primary" aria-hidden /><T>Code d'équipe</T></h2>
              <p className="mb-3 text-sm text-muted-foreground"><T>{"Donnez ce code à vos livreurs : ils le saisissent dans leur espace Livreur, sur cette même page."}</T></p>
              {data.code ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 px-4 py-2 font-mono text-2xl font-bold tracking-widest" data-testid="team-code">{data.code}</span>
                  <Button variant="outline" size="sm" onClick={() => { navigator.clipboard?.writeText(data.code ?? ""); toast.success("Code copié"); }}><Copy className="mr-1 h-4 w-4" /><T>Copier</T></Button>
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => makeCode(true)}><RefreshCw className="mr-1 h-4 w-4" /><T>Changer de code</T></Button>
                </div>
              ) : <Button disabled={busy} onClick={() => makeCode(false)}><KeyRound className="mr-1 h-4 w-4" /><T>Créer mon code d'équipe</T></Button>}
            </section>
          )}

          {data.can_own && (
            <section aria-labelledby="team-list" className="rounded-2xl border bg-card p-4">
              <h2 id="team-list" className="mb-3 flex items-center gap-2 font-display text-lg font-bold"><Users className="h-5 w-5 text-primary" aria-hidden /><T>Mon équipe</T>
                <Badge variant="secondary">{data.couriers.length}</Badge></h2>
              {data.couriers.length === 0 ? <p className="text-sm text-muted-foreground"><T>Aucun livreur pour l'instant. Partagez votre code d'équipe.</T></p> : (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {data.couriers.map((c) => (
                    <li key={c.courier_id} className="flex items-center gap-3 rounded-xl border p-3">
                      {c.photo_url ? <img src={c.photo_url} alt="" className="h-11 w-11 rounded-full object-cover" /> : <span className="flex h-11 w-11 items-center justify-center rounded-full bg-muted"><Bike className="h-5 w-5" aria-hidden /></span>}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{c.name ?? "Livreur"}</p>
                        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                          <span className={c.available ? "text-emerald-600" : ""}>{c.available ? "● Disponible" : "○ Hors ligne"}</span>
                          {c.rating ? <span className="inline-flex items-center gap-0.5"><Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden />{Number(c.rating).toFixed(1)}</span> : null}
                          <span>{c.deliveries} <T>courses</T></span>{c.active > 0 && <span className="text-primary">{c.active} <T>en cours</T></span>}
                        </p>
                      </div>
                      <Button variant="ghost" size="icon" aria-label={`Retirer ${c.name ?? "ce livreur"} de l'équipe`} onClick={() => remove(user!.id, c.courier_id, "Livreur retiré de l'équipe")}><UserMinus className="h-4 w-4" /></Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {data.can_own && data.waiting.length > 0 && (
            <section aria-labelledby="team-waiting" className="rounded-2xl border bg-card p-4">
              <h2 id="team-waiting" className="mb-3 flex items-center gap-2 font-display text-lg font-bold"><Truck className="h-5 w-5 text-primary" aria-hidden /><T>Livraisons à confier</T></h2>
              <ul className="grid gap-2">
                {data.waiting.map((w) => (
                  <li key={w.id} id={`livraison-${w.id}`} className="flex flex-wrap items-center gap-2 rounded-xl border p-3 text-sm">
                    <span className="font-mono font-semibold">{w.ref}</span>
                    <span className="text-muted-foreground">{w.distance_km} km · {fcfa(w.price)}</span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{w.address}</span>
                    {w.driver_id ? <Badge variant="outline"><T>Proposée à</T> {w.driver_name}</Badge> : <Badge variant="secondary"><T>Ouverte aux livreurs disponibles</T></Badge>}
                    <select aria-label={`Confier la livraison ${w.ref}`} className="h-9 rounded-md border bg-background px-2" value={w.driver_id ?? ""} onChange={(e) => assign(w.id, e.target.value || null)} disabled={!data.couriers.length}>
                      <option value="">Livreurs disponibles</option>
                      {data.couriers.map((c) => <option key={c.courier_id} value={c.courier_id}>{c.name ?? "Livreur"}{c.available ? "" : " (hors ligne)"}</option>)}
                    </select>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.is_courier && (
            <section aria-labelledby="my-teams" className="rounded-2xl border bg-card p-4">
              <h2 id="my-teams" className="mb-1 flex items-center gap-2 font-display text-lg font-bold"><Bike className="h-5 w-5 text-primary" aria-hidden /><T>Les équipes pour qui je livre</T></h2>
              <p className="mb-3 text-sm text-muted-foreground"><T>{"Une boutique ou un restaurant vous a donné son code ? Saisissez-le pour recevoir ses livraisons en priorité."}</T></p>
              <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) join(); }}>
                <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="L-XXXXXX" aria-label="Code d'équipe" className="max-w-[12rem] font-mono" maxLength={10} />
                <Button type="submit" disabled={busy || !code.trim()}><T>Rejoindre</T></Button>
              </form>
              {data.teams.length === 0 ? <p className="text-sm text-muted-foreground"><T>Vous ne faites partie d'aucune équipe.</T></p> : (
                <ul className="grid gap-2">
                  {data.teams.map((tm) => (
                    <li key={tm.owner_id} className="flex items-center justify-between gap-2 rounded-xl border p-3 text-sm">
                      <span className="font-semibold">{tm.name}</span>
                      <Button variant="ghost" size="sm" onClick={() => remove(tm.owner_id, user!.id, "Vous avez quitté l'équipe")}><LogOut className="mr-1 h-4 w-4" /><T>Quitter</T></Button>
                    </li>
                  ))}
                </ul>
              )}
              <Link to="/dashboard?espace=livreur" className="mt-3 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline"><T>Voir mes courses</T></Link>
            </section>
          )}

          {!data.can_own && !data.is_courier && (
            <div className="rounded-2xl border bg-card p-6 text-center text-sm">
              <p className="mb-3"><T>{"Cette page sert aux boutiques, aux restaurants et à leurs livreurs."}</T></p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button asChild variant="outline"><Link to="/dashboard?espace=vendeur"><T>Ouvrir l'espace Vendeur</T></Link></Button>
                <Button asChild><Link to="/driver-registration"><T>Devenir livreur</T></Link></Button>
              </div>
            </div>
          )}
        </div>
      )}
    </PageShell>
  );
}
