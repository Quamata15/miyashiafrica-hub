// Admin: everyday payments to settle, field agents, market reference prices, plans.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import CrudTable from "./CrudTable";
import type { Tables } from "@/integrations/supabase/types";
import { useSync } from "@/lib/sync";

function BillsQueue() {
  const [rows, setRows] = useState<(Tables<"bill_payments"> & { provider: { name: string; country: string } | null })[] | null>(null);
  const load = useCallback(() => {
    supabase.from("bill_payments").select("*, provider:bill_providers(name, country)").eq("status", "pending").order("created_at").limit(200)
      .then(({ data }) => setRows((data ?? []) as never));
  }, []);
  useEffect(load, [load]);
  const settle = async (id: string, ok: boolean) => {
    const ref = prompt(ok ? "Référence du reçu (code de recharge, n° de transaction) :" : "Motif de l'échec (envoyé au client) :");
    if (ref === null) return;
    const { error } = await supabase.rpc("settle_bill", { p_id: id, p_ok: ok, p_ref: ref });
    if (error) return toast.error(errMsg(error));
    toast.success(ok ? "Payé : le client reçoit son reçu" : "Remboursé sur le portefeuille du client"); load();
  };
  if (!rows) return null;
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">Réglez chaque paiement chez le fournisseur (agence, application marchand ou agrégateur), puis saisissez la référence. Un échec rembourse le client.</p>
      {rows.map((b) => (
        <Card key={b.id}><CardContent className="flex flex-wrap items-center gap-2 p-3 text-sm">
          <Badge variant="outline">{b.provider?.country}</Badge><span className="font-medium">{b.provider?.name}</span>
          <span className="font-mono">{b.account_ref}</span><span className="font-semibold">{fcfa(b.amount)}</span>
          <span className="text-xs text-muted-foreground">{new Date(b.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</span>
          <span className="ml-auto flex gap-2"><Button size="sm" onClick={() => settle(b.id, true)}>Payé</Button><Button size="sm" variant="outline" onClick={() => settle(b.id, false)}>Échec / rembourser</Button></span>
        </CardContent></Card>
      ))}
      {!rows.length && <p className="text-sm text-muted-foreground">Aucun paiement en attente.</p>}
    </div>
  );
}

function Agents() {
  const [rows, setRows] = useState<(Tables<"field_agents"> & { name?: string })[]>([]);
  const load = useCallback(async () => {
    const { data } = await supabase.from("field_agents").select("*").order("created_at", { ascending: false }).limit(200);
    const ids = (data ?? []).map((a) => a.user_id);
    const { data: p } = ids.length ? await supabase.from("profiles_public").select("user_id, full_name, username").in("user_id", ids) : { data: [] };
    const names = Object.fromEntries((p ?? []).map((x) => [x.user_id, x.username || x.full_name || "Compte"]));
    setRows((data ?? []).map((a) => ({ ...a, name: names[a.user_id] })));
  }, []);
  useSync(() => load());
  useEffect(() => { load(); }, [load]);
  const review = async (id: string, status: string) => {
    const { error } = await supabase.rpc("review_field_agent", { p_user: id, p_status: status });
    if (error) return toast.error(errMsg(error));
    load();
  };
  return (
    <div className="divide-y rounded-lg border text-sm">
      {rows.map((a) => (
        <div key={a.user_id} className="flex flex-wrap items-center gap-2 p-2">
          <span className="font-medium">{a.name ?? "Compte"}</span><Badge variant={a.status === "approved" ? "default" : a.status === "pending" ? "secondary" : "destructive"}>{a.status === "approved" ? "Validé" : a.status === "pending" ? "En attente" : "Suspendu"}</Badge>
          <span className="text-muted-foreground">{a.zone}</span>{a.motivation && <span className="w-full text-xs text-muted-foreground">{a.motivation}</span>}
          <span className="ml-auto flex gap-2">
            {a.status !== "approved" && <Button size="sm" onClick={() => review(a.user_id, "approved")}>Valider</Button>}
            {a.status !== "suspended" && <Button size="sm" variant="outline" onClick={() => review(a.user_id, "suspended")}>Suspendre</Button>}
          </span>
        </div>
      ))}
      {!rows.length && <p className="p-3 text-muted-foreground">Aucune candidature.</p>}
    </div>
  );
}

export default function AdminDaily() {
  return (
    <Tabs defaultValue="bills">
      <TabsList className="flex-wrap h-auto">
        <TabsTrigger value="bills">Factures à régler</TabsTrigger>
        <TabsTrigger value="agents">Agents terrain</TabsTrigger>
        <TabsTrigger value="prices">Prix du marché</TabsTrigger>
        <TabsTrigger value="providers">Fournisseurs</TabsTrigger>
        <TabsTrigger value="plans">Formules</TabsTrigger>
      </TabsList>
      <TabsContent value="bills" className="mt-4"><BillsQueue /></TabsContent>
      <TabsContent value="agents" className="mt-4"><Agents /></TabsContent>
      <TabsContent value="prices" className="mt-4">
        <p className="mb-3 text-sm text-muted-foreground">Prix de référence montrés dans « Ma liste de courses ». La liste de départ est indicative : vérifiez chaque prix au marché, puis cochez « Vérifié » pour l'afficher.</p>
        <CrudTable table="market_prices" order="label" defaults={{ city: "Lomé", verified: false }} fields={[
          { key: "label", label: "Produit", required: true }, { key: "unit", label: "Unité", required: true }, { key: "city", label: "Ville", required: true },
          { key: "price", label: "Prix (F)", type: "number", required: true }, { key: "source", label: "Source", hideInList: true }, { key: "verified", label: "Vérifié", type: "bool" },
        ]} />
      </TabsContent>
      <TabsContent value="providers" className="mt-4">
        <CrudTable table="bill_providers" order="country" defaults={{ country: "TG", category: "electricite", min_amount: 500, max_amount: 300000, is_active: true }} fields={[
          { key: "country", label: "Pays", required: true },
          { key: "category", label: "Catégorie", type: "select", options: [["electricite", "Électricité"], ["eau", "Eau"], ["credit", "Crédit"], ["internet", "Internet"], ["tv", "TV"], ["ecole", "École"], ["transport", "Transport"]] },
          { key: "name", label: "Nom", required: true }, { key: "ref_label", label: "Libellé de la référence", hideInList: true },
          { key: "min_amount", label: "Min (F)", type: "number" }, { key: "max_amount", label: "Max (F)", type: "number" }, { key: "is_active", label: "Actif", type: "bool" },
        ]} />
      </TabsContent>
      <TabsContent value="plans" className="mt-4">
        <CrudTable table="plans" order="sort" canDelete={false} canCreate={false} fields={[
          { key: "name", label: "Nom", required: true }, { key: "tagline", label: "Accroche" },
          { key: "price_month", label: "Prix / mois (F)", type: "number", required: true }, { key: "max_listings", label: "Produits max (vide = illimité)", type: "number" },
          { key: "ai_replies", label: "Réponses IA / mois", type: "number" }, { key: "sort", label: "Ordre", type: "number", hideInList: true }, { key: "is_active", label: "Active", type: "bool" },
        ]} />
      </TabsContent>
    </Tabs>
  );
}
