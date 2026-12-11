// Admin: compliance mode, escrow delay, commission rules, merchant rates, payment providers by country.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { errMsg } from "@/lib/ai";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import CrudTable from "./CrudTable";
import { refreshPaymentMode } from "@/lib/compliance";

const pct = (v: string | number) => `${(Number(v) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;
const toRate = (v: string | number) => {
  const n = Number(String(v).replace(",", ".").replace("%", ""));
  if (!Number.isFinite(n)) throw new Error("Taux invalide");
  return n > 1 ? n / 100 : n;   // "4" or "4 %" means 4 %, "0.04" too
};
const findUser = async (v: string) => {
  if (!v || /^[0-9a-f-]{36}$/.test(v)) return v || null;
  const { data } = await supabase.rpc("admin_find_user", { p_email: v });
  if (!data) throw new Error("Aucun compte avec cet e-mail");
  return data;
};

function Settings() {
  const [s, setS] = useState<Record<string, unknown>>({});
  const load = () => supabase.from("platform_settings").select("key, value").then(({ data }) => setS(Object.fromEntries((data ?? []).map((r) => [r.key, r.value]))));
  useEffect(() => { load(); }, []);
  const save = async (key: string, value: unknown) => {
    const { error } = await supabase.from("platform_settings").update({ value: value as never, updated_at: new Date().toISOString() }).eq("key", key);
    if (error) return toast.error(errMsg(error));
    toast.success("Réglage enregistré"); load(); refreshPaymentMode();
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="border-primary/40">
        <CardHeader className="pb-2"><CardTitle className="text-base">Séquestre (protection acheteur)</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span>{s.escrow_enabled === true ? "Activé : l'argent est bloqué jusqu'à la réception" : "Désactivé (lancement) : le vendeur est payé dès la commande"}</span>
            <Switch checked={s.escrow_enabled === true} onCheckedChange={(v) => { if (!v || confirm("Activer le séquestre ? Les nouveaux paiements seront bloqués jusqu'à la réception (ou " + String(s.escrow_hours ?? 24) + " h après la livraison).")) save("escrow_enabled", v); }} aria-label="Séquestre" />
          </div>
          <p className="text-xs text-muted-foreground">À activer quand le montage est validé (agrément ou partenaire agréé). Désactivé, une annulation avant l'envoi rembourse l'acheteur depuis le solde du vendeur ; s'il a déjà retiré, on passe par un litige.</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Mode conforme</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span>Paiement direct de chaque achat, sans recharge libre, épargne ni factures payées depuis le solde</span>
            <Switch checked={s.compliance_mode === true} onCheckedChange={(v) => save("compliance_mode", v)} aria-label="Mode conforme" />
          </div>
          <p className="text-xs text-muted-foreground">À garder activé tant qu'aucun établissement agréé (monnaie électronique ou paiement) ne porte le portefeuille. Les gains et remboursements restent retirables.</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Séquestre et grandes prestations</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); save("escrow_hours", Number(new FormData(e.currentTarget).get("h"))); }}>
            <div className="flex-1"><Label htmlFor="esc-h">Versement automatique après la livraison (heures, sans réclamation)</Label><Input id="esc-h" name="h" type="number" min={1} max={720} defaultValue={String(s.escrow_hours ?? 24)} key={String(s.escrow_hours)} /></div>
            <Button type="submit" variant="outline">OK</Button>
          </form>
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); save("large_service_amount", Number(new FormData(e.currentTarget).get("a"))); }}>
            <div className="flex-1"><Label htmlFor="lg-a">Prestation « grande » à partir de (FCFA)</Label><Input id="lg-a" name="a" type="number" min={0} defaultValue={String(s.large_service_amount ?? 500000)} key={String(s.large_service_amount)} /></div>
            <Button type="submit" variant="outline">OK</Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Frais de vente et parrainage</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="text-xs text-muted-foreground">
            Produits : commission + frais de paiement partagés entre l'acheteur (ajoutés au prix) et le vendeur (retirés de sa vente).
            Services : tout est retiré du paiement du prestataire. Plus d'espèces : tout se paie dans l'app.
          </p>
          {([
            ["payment_fee_pct", "Frais de paiement mobile money / carte (% du montant)", 3, 0, 10],
            ["sale_fee_buyer_share_pct", "Ventes de produits : part payée par l'acheteur (%)", 50, 0, 100],
            ["referral_min_purchase", "Parrainage : premier achat minimum du filleul (FCFA)", 2000, 0, 1000000],
            ["referral_monthly_cap", "Parrainage : bonus maximum par parrain et par mois", 30, 0, 1000],
            ["ambassador_first_sale_min", "Ambassadeur : première vente minimum du filleul (FCFA)", 5000, 0, 1000000],
          ] as const).map(([key, label, def, min, max]) => (
            <form key={key} className="flex items-end gap-2" onSubmit={(e) => {
              e.preventDefault();
              const v = Number(String(new FormData(e.currentTarget).get("v")).replace(",", "."));
              if (!(v >= min && v <= max)) return toast.error(`Valeur entre ${min} et ${max}`);
              save(key, v);
            }}>
              <div className="flex-1"><Label htmlFor={`fee-${key}`}>{label}</Label><Input id={`fee-${key}`} name="v" type="number" min={min} max={max} step="0.1" defaultValue={String(s[key] ?? def)} key={String(s[key])} /></div>
              <Button type="submit" variant="outline">OK</Button>
            </form>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

type Readiness = { key_set: boolean; key_kind: string; env: "live" | "sandbox"; webhook_secret_set: boolean; site_url_set: boolean; webhook_url: string;
  last_30_days: Record<string, Record<string, number>> };

/** FedaPay set-up checklist: what is configured (never the keys), sandbox first, then live. */
function FedapayReadiness() {
  const [r, setR] = useState<Readiness | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = () => { setErr(null); supabase.functions.invoke("fedapay-status").then(({ data, error }) => (error ? setErr(errMsg(error)) : setR(data as Readiness))); };
  useEffect(load, []);
  const Item = ({ ok, children }: { ok: boolean; children: React.ReactNode }) => <li className="flex gap-2"><span aria-hidden>{ok ? "✅" : "⬜"}</span><span>{children}</span></li>;
  if (err) return <Card><CardContent className="p-4 text-sm text-rose-700">{err} <Button size="sm" variant="outline" className="ml-2" onClick={load}>Réessayer</Button></CardContent></Card>;
  if (!r) return <p className="text-sm text-muted-foreground">Chargement…</p>;
  const steps = r.last_30_days;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card><CardHeader className="pb-2"><CardTitle className="text-base">État : {r.key_set ? (r.env === "live" ? "🟢 en production (live)" : "🟡 en test (sandbox)") : "⚪ non configuré"}</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          {!r.key_set && <p className="rounded-lg bg-amber-50 p-2 text-amber-900">Aucune clé FedaPay : personne ne peut recharger son portefeuille ni payer par mobile money. Les clients voient « paiement pas encore ouvert ».</p>}
          <ol className="space-y-1">
            <Item ok={r.key_set}>Clé secrète <code>FEDAPAY_SECRET_KEY</code> ajoutée dans Supabase → Edge Functions → Secrets ({r.key_kind === "none" ? "absente" : r.key_kind === "unknown" ? "format inconnu" : r.key_kind})</Item>
            <Item ok={r.webhook_secret_set}>Secret du webhook <code>FEDAPAY_WEBHOOK_SECRET</code> (FedaPay → Webhooks)</Item>
            <Item ok={r.site_url_set}><code>SITE_URL</code> renseignée (retour après paiement)</Item>
            <Item ok={(steps.sandbox?.approved ?? 0) > 0}>Un paiement test approuvé en sandbox</Item>
            <Item ok={r.env === "live"}>Passage en production : remplacer par la clé <code>sk_live_…</code> et le secret du webhook live</Item>
          </ol>
          <div><p className="text-xs text-muted-foreground">URL du webhook à coller dans FedaPay (sandbox puis live) :</p>
            <div className="mt-1 flex gap-2"><Input readOnly value={r.webhook_url} aria-label="URL du webhook FedaPay" /><Button size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(r.webhook_url).then(() => toast.success("Copié"))}>Copier</Button></div></div>
        </CardContent></Card>
      <Card><CardHeader className="pb-2"><CardTitle className="text-base">Transactions des 30 derniers jours</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {Object.keys(steps).length === 0 && <p className="text-muted-foreground">Aucune transaction.</p>}
          {Object.entries(steps).map(([env, by]) => <p key={env}><b>{env === "live" ? "Production" : "Test"}</b> : {Object.entries(by).map(([k, n]) => `${k} ${n}`).join(" · ")}</p>)}
          <p className="text-xs text-muted-foreground">Une transaction de test (sandbox) ne peut jamais créditer un portefeuille une fois la plateforme passée en production, et inversement. Le montant, la devise et le statut sont toujours relus auprès de FedaPay avant tout crédit.</p>
        </CardContent></Card>
    </div>
  );
}

export default function AdminPayments() {
  return (
    <Tabs defaultValue="settings">
      <TabsList className="flex-wrap h-auto">
        <TabsTrigger value="settings">Réglages</TabsTrigger>
        <TabsTrigger value="rules">Commissions</TabsTrigger>
        <TabsTrigger value="trades">Par activité</TabsTrigger>
        <TabsTrigger value="merchants">Par marchand</TabsTrigger>
        <TabsTrigger value="routes">Prestataires par pays</TabsTrigger>
        <TabsTrigger value="fedapay">FedaPay</TabsTrigger>
      </TabsList>
      <TabsContent value="fedapay" className="mt-4"><FedapayReadiness /></TabsContent>
      <TabsContent value="settings" className="mt-4"><Settings /></TabsContent>
      <TabsContent value="rules" className="mt-4">
        <p className="mb-3 text-sm text-muted-foreground">Ventes : 2 % en Gratuit, 1,5 % en Pro, 1 % en Business (plus les frais de paiement, partagés à moitié avec l'acheteur). Prestations : taux de l'activité, ou fourchette « grande » au-delà du montant réglé. Saisissez les taux en % (ex. 4) ou en fraction (0.04).</p>
        <CrudTable table="commission_rules" pk="key" order="key" canCreate={false} canDelete={false} fields={[
          { key: "label", label: "Type", required: true },
          { key: "rate", label: "Taux par défaut", required: true, toDb: toRate }, { key: "min_rate", label: "Minimum", required: true, toDb: toRate }, { key: "max_rate", label: "Maximum", required: true, toDb: toRate },
        ]} />
      </TabsContent>
      <TabsContent value="trades" className="mt-4">
        <CrudTable table="commission_by_trade" pk="business_type" order="business_type" fields={[
          { key: "business_type", label: "Activité", required: true },
          { key: "tier", label: "Taille", type: "select", options: [["service_small", "Petite prestation (3–5 %)"], ["service_large", "Grande / entreprise (5–10 %)"]] },
          { key: "rate", label: "Taux", required: true, toDb: toRate },
        ]} defaults={{ tier: "service_small", rate: 0.04 }} />
      </TabsContent>
      <TabsContent value="merchants" className="mt-4">
        <p className="mb-3 text-sm text-muted-foreground">Taux négocié d'un marchand (taille, volume, activité). Ventes entre 1 et 2 %, prestations entre 3 et 10 % : un taux hors fourchette est ramené à la borne. {pct(0.01)} = 1.</p>
        <CrudTable table="merchant_commissions" pk="user_id" order="updated_at" fields={[
          { key: "user_id", label: "Marchand (e-mail ou id)", required: true, toDb: findUser },
          { key: "sale_rate", label: "Taux ventes", toDb: (v: string) => (v === "" || v == null ? null : toRate(v)) },
          { key: "service_rate", label: "Taux prestations", toDb: (v: string) => (v === "" || v == null ? null : toRate(v)) },
          { key: "note", label: "Motif", type: "textarea" },
        ]} />
      </TabsContent>
      <TabsContent value="routes" className="mt-4">
        <p className="mb-3 text-sm text-muted-foreground">Pour chaque pays, le premier prestataire actif dont les clés sont réglées dans Supabase est utilisé ; les suivants servent de secours. Semoa : en attente de sa documentation CashPay.</p>
        <CrudTable table="payment_routes" pk="country,provider" order="country" fields={[
          { key: "country", label: "Pays (TG, BJ…)", required: true },
          { key: "provider", label: "Prestataire", type: "select", options: [["fedapay", "FedaPay"], ["cinetpay", "CinetPay"], ["flutterwave", "Flutterwave"], ["semoa", "Semoa"]] },
          { key: "priority", label: "Priorité", type: "number" }, { key: "enabled", label: "Actif", type: "bool" },
        ]} defaults={{ priority: 1, enabled: true }} />
      </TabsContent>
    </Tabs>
  );
}
