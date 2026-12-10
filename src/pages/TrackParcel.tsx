// Public tracking link sent to a parcel's recipient (/suivi/<token>): status, the driver on his way, the countdown.
// No address, no name, no phone number.
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { fcfa } from "@/lib/prefs";
import { PARCEL_STATUS, type DriverInfo, type Point } from "@/lib/delivery";
import SEOHead from "@/components/SEOHead";
import LiveMap from "@/components/delivery/LiveMap";
import DriverCard from "@/components/delivery/DriverCard";
import { Countdown } from "@/components/delivery/LiveCourse";
import DeliverySteps, { type Step } from "@/components/delivery/DeliverySteps";
import { Card, CardContent } from "@/components/ui/card";
import { AlertTriangle, CheckCircle2, Circle, KeyRound, Loader2, Package } from "lucide-react";

type T = {
  found: boolean; ref?: string; description?: string; status?: string; due_at?: string | null; picked_up_at?: string | null; delivered_at?: string | null;
  cash_to_collect?: number | null; driver_info?: DriverInfo | null; driver?: Point; destination?: Point; distance_km?: number | null; eta_min?: number | null;
  progress?: number | null; steps?: Step[]; payer?: string; paid_in_app?: boolean; app_due?: number | null;
};
const STEPS: [string, string][] = [["pending", "Envoi créé"], ["accepted", "Livreur en route vers l'expéditeur"], ["picked_up", "Colis en route vers vous"], ["delivered", "Livré"]];

export default function TrackParcel() {
  const { token = "" } = useParams();
  const { user } = useAuth();
  const [t, setT] = useState<T | null>(null);
  const [paying, setPaying] = useState(false);
  const fetchT = useCallback(() => supabase.rpc("track_parcel", { p_track: token }).then(({ data }) => (data as unknown as T) ?? { found: false }), [token]);
  useEffect(() => {
    let stop = false;
    const load = () => fetchT().then((d) => { if (!stop) setT(d); });
    load();
    const id = setInterval(load, 15000);
    return () => { stop = true; clearInterval(id); };
  }, [fetchT]);

  // The recipient pays the delivery in the app (never cash); the sender's guarantee is refunded.
  const pay = async () => {
    setPaying(true);
    const { error } = await supabase.rpc("pay_parcel_in_app", { p_track: token });
    setPaying(false);
    if (error) return toast.error(errMsg(error));
    toast.success("Livraison payée dans l'app. Merci !");
    setT(await fetchT());
  };

  const shell = (body: React.ReactNode) => (
    <div className="min-h-screen bg-muted/40 px-4 py-8">
      <SEOHead title="Suivi de colis — MIYASHI" description="Suivez votre colis MIYASHI en direct" noindex />
      <div className="mx-auto max-w-md space-y-4"><Link to="/" className="block text-center font-display text-xl font-bold">MIYASHI</Link>{body}</div>
    </div>
  );
  if (!t) return shell(<Card><CardContent className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></CardContent></Card>);
  if (!t.found) return shell(<Card><CardContent className="space-y-2 p-6 text-center"><AlertTriangle className="mx-auto h-8 w-8 text-amber-500" /><p className="font-semibold">Lien de suivi introuvable</p></CardContent></Card>);

  const cur = Math.max(0, STEPS.findIndex(([s]) => s === t.status));
  return shell(<>
    <Card><CardContent className="space-y-4 p-5">
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-primary/10 p-2"><Package className="h-6 w-6 text-primary" /></span>
        <div><p className="text-xs text-muted-foreground">Colis {t.ref}</p><p className="font-semibold">{t.description}</p><p className="text-sm text-primary">{PARCEL_STATUS[t.status ?? ""] ?? t.status}</p></div>
      </div>
      {t.status === "cancelled" ? <p className="font-semibold text-destructive">Envoi annulé par l'expéditeur.</p> : t.steps && t.steps.length > 0 ? (
        <DeliverySteps steps={t.steps} progress={["picked_up", "delivered"].includes(t.status ?? "") ? t.progress : null} />
      ) : (
        <ol className="space-y-1.5">
          {STEPS.map(([s, l], i) => (
            <li key={s} className={`flex items-center gap-2 text-sm ${i <= cur ? "font-medium" : "text-muted-foreground"}`}>
              {i <= cur ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <Circle className="h-4 w-4" />}{l}
            </li>
          ))}
        </ol>
      )}
      {t.status === "picked_up" && <Countdown due={t.due_at} big />}
      {t.status === "delivered" && t.delivered_at && <p className="text-sm text-emerald-700 dark:text-emerald-300">Livré le {new Date(t.delivered_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}.</p>}
    </CardContent></Card>
    {Number(t.app_due) > 0 && (
      <Card className="border-primary/40"><CardContent className="space-y-2 p-4 text-sm">
        <p className="font-semibold">Livraison à payer : {fcfa(Number(t.app_due))}</p>
        <p className="text-muted-foreground">Payez dans l'app, jamais en espèces au livreur.</p>
        {user ? <Button className="w-full" disabled={paying} onClick={pay}>{paying ? <Loader2 className="h-4 w-4 animate-spin" /> : `Payer ${fcfa(Number(t.app_due))} dans l'app`}</Button>
          : <Button asChild className="w-full"><Link to={`/auth?next=${encodeURIComponent(`/suivi/${token}`)}`}>Se connecter pour payer</Link></Button>}
      </CardContent></Card>
    )}
    {t.paid_in_app && t.status !== "delivered" && <p className="text-center text-sm text-emerald-700 dark:text-emerald-300">Livraison payée dans l'app.</p>}
    {t.driver_info && <DriverCard info={t.driver_info} />}
    {t.status === "picked_up" && (t.driver ? (<>
      <p className="text-sm">Le livreur est à {t.distance_km ?? "?"} km{t.eta_min ? `, arrivée dans environ ${t.eta_min} min` : ""}.</p>
      <LiveMap driver={t.driver} destination={t.destination} phase="to_dropoff" />
    </>) : <p className="text-sm text-muted-foreground">La position du livreur s'affichera dès qu'il la partage.</p>)}
    {["accepted", "picked_up"].includes(t.status ?? "") && (
      <Card><CardContent className="space-y-1 p-4 text-sm">
        <p className="flex items-center gap-2 font-semibold"><KeyRound className="h-4 w-4 text-primary" />À l'arrivée du livreur</p>
        <p className="text-muted-foreground">Vérifiez que c'est la personne de la photo. Ouvrez et vérifiez le colis, puis donnez-lui le code de 6 chiffres reçu de l'expéditeur.</p>
        {t.cash_to_collect ? <p className="font-semibold">Ancien envoi payé en espèces : {fcfa(t.cash_to_collect)}. Les nouveaux envois se paient dans l'app.</p> : null}
      </CardContent></Card>
    )}
  </>);
}
