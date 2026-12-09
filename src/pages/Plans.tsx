// Plans: Free, Pro, Business and the AI assistant add-on, paid from the wallet.
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { fcfa } from "@/lib/prefs";
import { errMsg } from "@/lib/ai";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Check, Crown, Sparkles } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";

type Plan = Tables<"plans">;
type Mine = { plan: Plan; subscriptions: { plan_id: string; name: string; kind: string; until: string; auto_renew: boolean }[]; listings: number; ai_quota: number; ai_used: number };
const DURATIONS = [[1, "1 mois"], [3, "3 mois"], [12, "12 mois (2 offerts)"]] as const;

export default function Plans() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [mine, setMine] = useState<Mine | null>(null);
  const [months, setMonths] = useState<1 | 3 | 12>(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [rates, setRates] = useState<{ sale: number; service: number; service_large: number; large_from: number; payment_fee_pct?: number; buyer_share_pct?: number } | null>(null);

  const load = () => {
    supabase.from("plans").select("*").eq("is_active", true).order("sort").then(({ data }) => setPlans(data ?? []));
    if (user) {
      supabase.rpc("my_plan").then(({ data }) => setMine(data as Mine));
      supabase.rpc("my_commission").then(({ data }) => data && setRates(data as never));
    }
  };
  useEffect(load, [user]);

  const subscribe = async (p: Plan) => {
    if (!user) return navigate("/auth");
    const price = p.price_month * (months === 12 ? 10 : months);
    if (p.price_month > 0 && !confirm(`${p.name} pour ${months} mois : ${fcfa(price)} prélevés sur votre portefeuille (moins les jours non utilisés de votre formule actuelle). Continuer ?`)) return;
    setBusy(p.id);
    const { data, error } = await supabase.rpc("subscribe_plan", { p_plan: p.id, p_months: months });
    setBusy(null);
    if (error) {
      toast.error(errMsg(error));
      if (error.message.includes("Solde insuffisant")) navigate("/wallet");
      return;
    }
    const r = data as { charged: number };
    toast.success(p.price_month ? `${p.name} activée${r.charged ? ` — ${fcfa(r.charged)} prélevés` : ""}` : "Vous repasserez en Gratuit à la fin de la période payée");
    load();
  };
  const renew = async (planId: string, on: boolean) => {
    const { error } = await supabase.rpc("set_plan_auto_renew", { p_plan: planId, p_on: on });
    if (error) return toast.error(errMsg(error));
    load();
  };

  const current = mine?.plan.id ?? "gratuit";
  const active = (id: string) => mine?.subscriptions.find((s) => s.plan_id === id);
  return (
    <PageShell wide title="Formules" description="Commencez gratuitement. Payez seulement quand votre activité grandit.">
      {mine && (
        <Card className="mb-4">
          <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
            <span>Votre formule : <strong>{mine.plan.name}</strong></span>
            <span>{mine.listings} / {mine.plan.max_listings ?? "∞"} produits et services</span>
            {mine.ai_quota > 0 && <span>Assistant IA : {mine.ai_used} / {mine.ai_quota} réponses ce mois-ci</span>}
            {mine.subscriptions.map((s) => (
              <span key={s.plan_id} className="flex items-center gap-2">
                {s.name} jusqu'au {new Date(s.until).toLocaleDateString("fr-FR")}
                <Switch checked={s.auto_renew} onCheckedChange={(v) => renew(s.plan_id, v)} aria-label={`Renouvellement automatique ${s.name}`} />
                <span className="text-xs text-muted-foreground">renouvellement auto</span>
              </span>
            ))}
          </CardContent>
        </Card>
      )}
      <div className="mb-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Durée">
        {DURATIONS.map(([m, l]) => (
          <button key={m} type="button" role="radio" aria-checked={months === m} onClick={() => setMonths(m)} className={`rounded-full border px-3 py-1.5 text-sm ${months === m ? "border-primary bg-primary/10 font-medium" : ""}`}>{l}</button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {plans.map((p) => {
          const isCurrent = p.kind === "plan" ? current === p.id : !!active(p.id);
          return (
            <Card key={p.id} className={`flex flex-col ${p.id === "business" ? "border-primary" : ""}`}>
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  {p.kind === "addon" ? <Sparkles className="h-5 w-5 text-primary" /> : p.price_month > 0 ? <Crown className="h-5 w-5 text-primary" /> : null}
                  <CardTitle className="text-lg">{p.name}</CardTitle>
                  {p.kind === "addon" && <Badge variant="outline">Option</Badge>}
                  {isCurrent && <Badge>Actuelle</Badge>}
                </div>
                <p className="text-sm text-muted-foreground">{p.tagline}</p>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-3">
                <p><span className="text-3xl font-bold">{p.price_month ? fcfa(p.price_month) : "0 FCFA"}</span>{p.price_month > 0 && <span className="text-sm text-muted-foreground"> / mois</span>}</p>
                {p.price_month > 0 && months > 1 && <p className="-mt-2 text-xs text-muted-foreground">{fcfa(p.price_month * (months === 12 ? 10 : months))} pour {months} mois</p>}
                <ul className="flex-1 space-y-1.5 text-sm">{p.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />{f}</li>)}</ul>
                {p.price_month === 0
                  ? <Button variant="outline" disabled={current === "gratuit" || busy !== null} onClick={() => subscribe(p)}>{current === "gratuit" ? "Formule actuelle" : "Revenir au Gratuit"}</Button>
                  : <Button onClick={() => subscribe(p)} disabled={busy !== null}>{busy === p.id ? "…" : isCurrent ? "Prolonger" : p.kind === "addon" ? "Ajouter l'option" : "Choisir " + p.name}</Button>}
              </CardContent>
            </Card>
          );
        })}
      </div>
      <p className="mt-6 text-sm text-muted-foreground">
        Paiement depuis votre <Link to="/wallet" className="text-primary underline">portefeuille</Link>. Toutes les formules incluent la page en ligne, le paiement sécurisé, la caisse, les tickets, les rendez-vous et la livraison.
        Commission sur les ventes en ligne seulement (rien sur la caisse de votre boutique) : 1 à 2 % sur les produits (2 % en Gratuit, 1,5 % en Pro, 1 % en Business),
        3 à 5 % sur les petites prestations, 5 à 10 % pour les grandes prestations et entreprises. S'y ajoutent les frais de paiement mobile money ou carte
        ({rates?.payment_fee_pct ?? 3} % du montant, rien sur le paiement à la livraison). Produits : commission et frais sont partagés à moitié avec l'acheteur.
        Prestations : ils sont retirés de votre paiement.
        {rates && <> Vos taux : <strong>{(rates.sale * 100).toLocaleString("fr-FR")} %</strong> sur les ventes, <strong>{(rates.service * 100).toLocaleString("fr-FR")} %</strong> sur les prestations{rates.service_large !== rates.service ? <> ({(rates.service_large * 100).toLocaleString("fr-FR")} % au-delà de {rates.large_from.toLocaleString("fr-FR")} FCFA)</> : null}.</>}
      </p>
    </PageShell>
  );
}
