// Lot 16 · mes abonnements produits (commandes automatiques payées par le portefeuille).
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { EVERY } from "@/components/commerce/SubscribeButton";
import PageShell, { EmptyState } from "@/components/layout/PageShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Repeat } from "lucide-react";
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";
import { T, useT } from "@/lib/i18n";
import { useSync } from "@/lib/sync";

type Sub = Tables<"product_subscriptions"> & { product?: { title: string; price: number; images: string[] | null } | null };

export default function ProductSubscriptions() {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const [subs, setSubs] = useState<Sub[] | null>(null);
  const load = useCallback(() => {
    if (!user) return;
    supabase.from("product_subscriptions").select("*, product:products(title, price, images)").eq("buyer_id", user.id).neq("status", "cancelled")
      .order("next_at").then(({ data }) => setSubs((data as Sub[]) ?? []));
  }, [user]);
  useSync(() => load());
  useEffect(() => { load(); }, [load]);
  const act = async (s: Sub, action: "pause" | "resume" | "cancel" | "skip", ok: string) => {
    const { error } = await supabase.rpc("set_product_subscription", { p_id: s.id, p_action: action });
    if (error) return toast.error(errMsg(error));
    toast.success(ok); load();
  };
  return (
    <PageShell title={trUi("Mes abonnements")} description="Vos articles livrés automatiquement, payés depuis votre portefeuille.">
      {subs && !subs.length && <EmptyState icon={<Repeat className="h-6 w-6" />} title={trUi("Aucun abonnement")}><T>{"Sur une fiche produit (savon, riz, couches, crédit…), choisissez « S'abonner »."}</T>{" "}<Link to="/marketplace" className="text-primary underline"><T>{"Voir les produits"}</T></Link></EmptyState>}
      <div className="space-y-3">
        {subs?.map((s) => (
          <Card key={s.id}><CardContent className="flex flex-wrap items-center gap-3 p-4">
            {s.product?.images?.[0] && <img src={s.product.images[0]} alt="" loading="lazy" className="h-14 w-14 rounded object-cover" />}
            <div className="min-w-0 flex-1">
              <Link to={`/product/${s.product_id}`} className="font-medium hover:text-primary">{s.product?.title ?? trUi("Produit")}</Link>
              <p className="text-sm text-muted-foreground">{s.quantity} × {fcfa(s.product?.price ?? 0)} · {EVERY[s.every_days] ?? `${s.every_days} jours`}
                {s.status === "active" ? ` · prochain envoi le ${new Date(s.next_at).toLocaleDateString("fr-FR")}` : ""}</p>
              {s.last_error && <p className="text-xs text-destructive"><T>{"Dernier essai :"}</T>{" "}{s.last_error}</p>}
            </div>
            <Badge variant={s.status === "active" ? "default" : "secondary"}>{s.status === "active" ? trUi("Actif") : trUi("En pause")}</Badge>
            <div className="flex w-full flex-wrap gap-2 sm:w-auto">
              {s.status === "active" && <Button size="sm" variant="outline" onClick={() => act(s, "skip", "Prochain envoi sauté.")}><T>{"Sauter le prochain"}</T></Button>}
              {s.status === "active" ? <Button size="sm" variant="outline" onClick={() => act(s, "pause", "Abonnement en pause.")}><T>{"Pause"}</T></Button>
                : <Button size="sm" onClick={() => act(s, "resume", "Abonnement relancé.")}><T>{"Reprendre"}</T></Button>}
              <Button size="sm" variant="ghost" className="text-destructive" onClick={() => act(s, "cancel", "Abonnement arrêté.")}><T>{"Arrêter"}</T></Button>
            </div>
          </CardContent></Card>
        ))}
      </div>
    </PageShell>
  );
}
