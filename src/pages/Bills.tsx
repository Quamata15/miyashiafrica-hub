// Everyday payments from the wallet: electricity, water, airtime, TV, school, transport.
import { COMPLIANCE_TEXT, useComplianceMode } from "@/lib/compliance";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { fcfa } from "@/lib/prefs";
import { errMsg } from "@/lib/ai";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Droplets, GraduationCap, Bus, Phone, Tv, Wifi, Zap } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";

type Provider = Tables<"bill_providers">;
type Pay = Tables<"bill_payments">;
const CATS = { electricite: ["Électricité", Zap], eau: ["Eau", Droplets], credit: ["Crédit et forfaits", Phone], internet: ["Internet", Wifi], tv: ["Télévision", Tv], ecole: ["École", GraduationCap], transport: ["Transport", Bus] } as const;
const COUNTRIES: Record<string, string> = { TG: "Togo", BJ: "Bénin", CI: "Côte d'Ivoire", SN: "Sénégal", BF: "Burkina Faso", ML: "Mali" };
const STATUS: Record<string, [string, "default" | "secondary" | "destructive"]> = { pending: ["En cours", "secondary"], done: ["Payé", "default"], failed: ["Remboursé", "destructive"] };

export default function Bills() {
  const { user } = useAuth();
  const [providers, setProviders] = useState<Provider[]>([]);
  const [history, setHistory] = useState<Pay[]>([]);
  const [country, setCountry] = useState("TG");
  const [cat, setCat] = useState<keyof typeof CATS>("electricite");
  const [pid, setPid] = useState<number | null>(null);
  const [ref, setRef] = useState("");
  const [amount, setAmount] = useState("");
  const [balance, setBalance] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const strict = useComplianceMode();

  const load = () => {
    if (!user) return;
    supabase.from("bill_payments").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(30).then(({ data }) => setHistory(data ?? []));
    supabase.from("wallets").select("balance").eq("user_id", user.id).maybeSingle().then(({ data }) => setBalance(data ? Number(data.balance) : 0));
  };
  useEffect(() => { supabase.from("bill_providers").select("*").eq("is_active", true).order("name").then(({ data }) => setProviders(data ?? [])); }, []);
  useEffect(load, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => providers.filter((p) => p.country === country && p.category === cat), [providers, country, cat]);
  const prov = providers.find((p) => p.id === pid) ?? null;
  useEffect(() => { setPid(list[0]?.id ?? null); }, [list]);

  const pay = async () => {
    if (!prov) return;
    const amt = Math.round(Number(amount));
    if (!confirm(`${prov.name} — ${ref}\n${fcfa(amt)} prélevés sur votre portefeuille. Continuer ?`)) return;
    setBusy(true);
    const { error } = await supabase.rpc("pay_bill", { p_provider: prov.id, p_account_ref: ref, p_amount: amt });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    toast.success("Paiement enregistré : vous recevez le reçu dès qu'il est réglé (24 h au plus)");
    setRef(""); setAmount(""); load();
  };

  return (
    <PageShell wide title="Factures et crédit" description="Payez l'électricité, l'eau, le crédit téléphone et plus, depuis votre portefeuille, sans faire la queue.">
      <div className="grid gap-4 lg:grid-cols-[1fr_360px] lg:items-start">
        <Card>
          <CardContent className="space-y-4 p-4">
            <div className="flex flex-wrap gap-2">{Object.entries(COUNTRIES).map(([k, l]) => <Button key={k} size="sm" variant={country === k ? "default" : "outline"} onClick={() => setCountry(k)}>{l}</Button>)}</div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-7">
              {(Object.keys(CATS) as (keyof typeof CATS)[]).map((k) => {
                const [label, Icon] = CATS[k];
                const n = providers.filter((p) => p.country === country && p.category === k).length;
                return (
                  <button key={k} type="button" disabled={!n} onClick={() => setCat(k)} className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-xs disabled:opacity-40 ${cat === k ? "border-primary bg-primary/10" : ""}`}>
                    <Icon className="h-5 w-5" />{label}
                  </button>
                );
              })}
            </div>
            {strict ? <p className="rounded-lg bg-primary/10 p-3 text-sm">Le paiement des factures depuis le portefeuille est momentanément suspendu. {COMPLIANCE_TEXT}</p> : list.length ? <>
              <div><Label htmlFor="b-prov">Service</Label>
                <select id="b-prov" value={pid ?? ""} onChange={(e) => setPid(Number(e.target.value))} className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                  {list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select></div>
              <div><Label htmlFor="b-ref">{prov?.ref_label ?? "Référence"}</Label><Input id="b-ref" value={ref} onChange={(e) => setRef(e.target.value)} inputMode={cat === "credit" ? "tel" : "text"} maxLength={40} /></div>
              <div><Label htmlFor="b-amt">Montant (FCFA)</Label><Input id="b-amt" type="number" min={prov?.min_amount} max={prov?.max_amount} value={amount} onChange={(e) => setAmount(e.target.value)} />
                {prov && <p className="mt-1 text-xs text-muted-foreground">Entre {fcfa(prov.min_amount)} et {fcfa(prov.max_amount)} · sans frais</p>}</div>
              <Button className="w-full" onClick={pay} disabled={busy || ref.trim().length < 3 || !(Number(amount) > 0)}>{busy ? "…" : `Payer ${amount ? fcfa(Number(amount)) : ""}`}</Button>
              <p className="text-xs text-muted-foreground">Le paiement est réglé auprès du fournisseur par l'équipe MIYASHI, en 24 h au plus ; vous recevez le reçu (code de recharge, n° de transaction) en notification. En cas d'échec, le montant revient sur votre portefeuille.</p>
            </> : <p className="text-sm text-muted-foreground">Bientôt disponible pour ce pays.</p>}
          </CardContent>
        </Card>
        <div className="space-y-4">
          <Card><CardContent className="p-4 text-sm">Solde du portefeuille : <strong>{balance == null ? "…" : fcfa(balance)}</strong> <Link to="/wallet" className="ml-2 text-primary underline">Recharger</Link></CardContent></Card>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Mes paiements</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {history.map((h) => {
                const p = providers.find((x) => x.id === h.provider_id);
                return (
                  <div key={h.id} className="rounded-lg border p-2">
                    <div className="flex items-center justify-between gap-2"><span className="font-medium">{p?.name ?? "Paiement"}</span><Badge variant={STATUS[h.status][1]}>{STATUS[h.status][0]}</Badge></div>
                    <p className="text-muted-foreground">{h.account_ref} · {fcfa(h.amount)} · {new Date(h.created_at).toLocaleDateString("fr-FR")}</p>
                    {h.receipt_ref && <p>Reçu : <span className="font-mono">{h.receipt_ref}</span></p>}
                    {h.failure_reason && <p className="text-destructive">{h.failure_reason}</p>}
                  </div>
                );
              })}
              {!history.length && <p className="text-muted-foreground">Aucun paiement pour le moment.</p>}
            </CardContent>
          </Card>
        </div>
      </div>
    </PageShell>
  );
}
