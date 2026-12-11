// Driver space: earnings (day, week, month, 14 days), activity and rating, vehicles and papers, the agency he drives for
// (join with a code, leave), rental missions given by the agency with their check-in / check-out reports, busy areas.
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { mrpc, STATUS_LABEL, STATUS_TONE, when } from "@/lib/mobility";
import { DOCS_LABEL, type DriverSpace } from "@/lib/mobility-spaces";
import PageShell from "@/components/layout/PageShell";
import MiniBars from "@/components/transport/MiniBars";
import InspectionPanel from "@/components/transport/InspectionPanel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Building2, CarFront, Flame, Loader2, Navigation, Star, Wallet } from "lucide-react";
import { T, useT } from "@/lib/i18n";
import { useSync } from "@/lib/sync";
import { useFocusTarget } from "@/lib/focus";

const Stat = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground"><T>{label}</T></p><p className="text-xl font-bold">{value}</p>{hint && <p className="text-[11px] text-muted-foreground"><T>{hint}</T></p>}</CardContent></Card>
);

export default function TransportDriver() {
  const { t: trUi } = useT();
  const [params] = useSearchParams();
  const [s, setS] = useState<DriverSpace | null>(null);
  useFocusTarget("course", "course");
  const [code, setCode] = useState(params.get("code") ?? "");
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => mrpc<DriverSpace>("mobility_driver_space").then(setS).catch((e) => toast.error(errMsg(e))), []);
  useSync(() => load());
  useEffect(() => { load(); }, [load]);

  const join = async () => {
    setBusy(true);
    try { const r = await mrpc<{ agency: string; share_pct: number }>("join_agency", { p_code: code }); toast.success(`Bienvenue chez ${r.agency} : vous gardez ${r.share_pct} % de chaque course`); setCode(""); load(); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const leave = async () => {
    if (!window.confirm("Quitter votre agence ? Le véhicule confié lui sera rendu.")) return;
    try { await mrpc("agency_remove_driver", { p_driver: null }); toast.success("Vous avez quitté l'agence"); load(); } catch (e) { toast.error(errMsg(e)); }
  };

  if (!s) return <PageShell title={trUi("Espace chauffeur")}><div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></PageShell>;
  const acceptRate = s.stats.accepted_30d > 0 ? Math.round((100 * (s.stats.accepted_30d - s.stats.cancelled_by_me)) / s.stats.accepted_30d) : null;
  return (
    <PageShell wide title={trUi("Espace chauffeur")} description="Vos gains, vos courses, votre véhicule et votre agence. Tout est payé dans l'app, jamais en espèces."
      actions={<>
        <Button asChild><Link to="/transport/conduire"><Navigation className="mr-1 h-4 w-4" />{s.online ? trUi("Mode conduite (en ligne)") : trUi("Passer en ligne")}</Link></Button>
        <Button variant="outline" asChild><Link to="/wallet"><Wallet className="mr-1 h-4 w-4" /><T>{"Retirer mes gains"}</T></Link></Button>
      </>}>
      {s.active_trip && (
        <Card className="mb-4 border-primary"><CardContent className="flex flex-wrap items-center justify-between gap-2 p-3">
          <p className="font-medium"><T>{"Une course est en cours."}</T></p><Button size="sm" asChild><Link to="/transport/conduire"><T>{"Reprendre la course"}</T></Link></Button>
        </CardContent></Card>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Aujourd'hui" value={fcfa(s.earnings.today)} hint={s.online ? "Vous êtes en ligne" : "Hors ligne"} />
        <Stat label="Cette semaine" value={fcfa(s.earnings.week)} />
        <Stat label="Ce mois" value={fcfa(s.earnings.month)} hint={`${s.stats.trips_month} courses · ${s.stats.km_month} km`} />
        <Stat label="Portefeuille" value={fcfa(s.balance ?? 0)} hint="Retrait vers Mobile Money" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card><CardHeader className="pb-2"><CardTitle className="text-base"><T>{"Gains des 14 derniers jours"}</T></CardTitle></CardHeader>
          <CardContent><MiniBars label="Gains par jour" data={s.by_day.map((d) => ({ key: d.day, short: new Date(d.day).toLocaleDateString("fr-FR", { day: "2-digit" }), value: Number(d.amount) }))} /></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-base"><T>{"Qualité"}</T></CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="flex items-center gap-2"><Star className="h-4 w-4 text-amber-500" />{s.stats.rating ? `${s.stats.rating} / 5 (${s.stats.ratings} avis)` : trUi("Pas encore de note")}</p>
            <p>{s.stats.trips_total} {" "}<T>{"courses terminées"}</T></p>
            <p>{acceptRate === null ? trUi("Aucune course ces 30 derniers jours") : `${Math.max(0, acceptRate)} % des courses acceptées menées au bout (30 j)`}</p>
            {s.stats.cancelled_by_me > 2 && <p className="text-xs text-amber-700 dark:text-amber-300"><T>{"Trop d'annulations font baisser votre visibilité."}</T></p>}
          </CardContent></Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><CarFront className="h-4 w-4" /><T>{"Mes véhicules"}</T></CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {s.vehicles.length === 0 ? (
              <div className="space-y-2 text-sm"><p className="text-muted-foreground"><T>{"Ajoutez votre zem ou votre voiture, ou rejoignez une agence qui vous confie un véhicule."}</T></p>
                <Button size="sm" asChild><Link to="/transport/conduire"><T>{"Ajouter un véhicule"}</T></Link></Button></div>
            ) : s.vehicles.map((v) => (
              <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 text-sm">
                <div><p className="font-medium">{v.name}{v.plate ? ` · ${v.plate}` : ""}</p>
                  <p className="text-xs text-muted-foreground">{v.from_agency ? trUi("Véhicule de l'agence") : trUi("Mon véhicule")} · {v.status === "approved" ? trUi("validé") : v.status === "pending" ? trUi("en vérification") : v.status}{v.is_available ? trUi(" · en ligne") : ""}</p></div>
                <span className={`rounded-full px-2 py-0.5 text-[11px] ${DOCS_LABEL[v.docs].tone}`}><T>{DOCS_LABEL[v.docs].label}</T></span>
              </div>
            ))}
          </CardContent></Card>

        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Building2 className="h-4 w-4" /><T>{"Agence"}</T></CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {s.agency ? (<>
              <p><T>{"Vous conduisez pour"}</T>{" "}<Link className="font-medium text-primary underline" to={`/transport/agence/${s.agency.slug}`}>{s.agency.name}</Link> ({s.agency.city}).</p>
              <p><T>{"Votre part :"}</T>{" "}<b>{s.agency.share_pct} %</b> {" "}<T>{"du montant net de chaque course, versée automatiquement dans votre portefeuille."}</T></p>
              <p><T>{"Véhicule confié :"}</T>{" "}{s.agency.vehicle ?? trUi("aucun pour l'instant")}</p>
              <Button size="sm" variant="outline" onClick={leave}><T>{"Quitter l'agence"}</T></Button>
            </>) : (<>
              <p className="text-muted-foreground"><T>{"Une agence de location ou un propriétaire de flotte vous a donné un code ? Entrez-le pour conduire ses véhicules."}</T></p>
              <div className="flex gap-2"><Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={trUi("Code d'invitation")} maxLength={12} aria-label={trUi("Code d'invitation")} />
                <Button disabled={busy || code.length < 6} onClick={join}><T>{"Rejoindre"}</T></Button></div>
              <p className="text-xs text-muted-foreground"><T>{"Vous avez plusieurs véhicules ?"}</T>{" "}<Link className="text-primary underline" to="/transport/entreprise"><T>{"Créez votre agence"}</T></Link>.</p>
            </>)}
          </CardContent></Card>
      </div>

      {s.missions.length > 0 && (
        <Card className="mt-4"><CardHeader className="pb-2"><CardTitle className="text-base"><T>{"Missions de location ("}</T>{s.missions.length})</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {s.missions.map((m) => (
              <div key={m.id} id={`course-${m.id}`} className="rounded-lg border p-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{m.code} · {m.vehicle} {" "}<T>{"· client"}</T>{" "}{m.rider_name}</p>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] ${STATUS_TONE[m.status]}`}>{STATUS_LABEL[m.status]}</span>
                </div>
                <p className="text-xs text-muted-foreground">{when(m.start_at)}{m.end_at ? ` → ${when(m.end_at)}` : ""} · {m.pickup_address}{m.dropoff_address ? ` → ${m.dropoff_address}` : ""}</p>
                <Button size="sm" variant="ghost" className="mt-1 px-0" onClick={() => setOpen(open === m.id ? null : m.id)}>{open === m.id ? trUi("Fermer") : trUi("État des lieux")}</Button>
                {open === m.id && <InspectionPanel tripId={m.id} status={m.status} side="provider" />}
              </div>
            ))}
          </CardContent></Card>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Flame className="h-4 w-4 text-orange-500" /><T>{"Où sont les clients"}</T></CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p className="text-xs text-muted-foreground">{s.open_requests} {" "}<T>{"demande(s) ouverte(s) près de vous maintenant."}</T></p>
            {s.hot_areas.length === 0 ? <p className="text-muted-foreground"><T>{"Pas encore assez de demandes aujourd'hui."}</T></p>
              : s.hot_areas.map((h) => <p key={h.area} className="flex justify-between"><span>{h.area}</span><span className="text-muted-foreground">{h.requests} {" "}<T>{"demandes (24 h)"}</T></span></p>)}
          </CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-base"><T>{"Derniers avis"}</T></CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {s.reviews.length === 0 ? <p className="text-muted-foreground"><T>{"Vos avis clients s'afficheront ici."}</T></p>
              : s.reviews.map((r, i) => <p key={i}><span className="text-amber-500">{"★".repeat(r.rating)}</span> {r.review ?? ""} <span className="text-xs text-muted-foreground">{new Date(r.at).toLocaleDateString("fr-FR")}</span></p>)}
          </CardContent></Card>
      </div>
      <p className="mt-4 text-xs text-muted-foreground"><T>{"Rappels : papiers à jour pour rester en ligne, jamais d'espèces ni de numéro échangé avec le client, bouton SOS disponible pendant chaque course."}</T></p>
    </PageShell>
  );
}
