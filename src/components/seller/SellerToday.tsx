// Modern seller "today" card (#48): the day at a glance with the next useful action.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Eye, MessageSquare, Package, PackageX, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { TrustBadge } from "@/components/trust/TrustBits";
import { useAuth } from "@/hooks/useAuth";
import { useLive } from "@/hooks/useLive";

type Today = { sales_today: number; revenue_today: number; revenue_yesterday: number; to_ship: number; unread: number; low_stock: number; views_today: number; balance: number };
const f = (n: number) => Math.round(n).toLocaleString("fr-FR");

export function SellerToday() {
  const { user } = useAuth();
  const [d, setD] = useState<Today | null>(null);
  const load = useCallback(() => { supabase.rpc("seller_today").then(({ data }) => setD((data as Today) ?? null)); }, []);
  useEffect(load, [load]);
  useLive("orders", user ? `seller_id=eq.${user.id}` : null, load);
  if (!d) return <Skeleton className="h-36 w-full rounded-2xl" />;
  const diff = d.revenue_yesterday > 0 ? Math.round(((d.revenue_today - d.revenue_yesterday) / d.revenue_yesterday) * 100) : null;
  const tiles = [
    { icon: Package, label: "À expédier", value: d.to_ship, to: "/dashboard?espace=vendeur&onglet=commandes", alert: d.to_ship > 0 },
    { icon: MessageSquare, label: "Messages non lus", value: d.unread, to: "/messages", alert: d.unread > 0 },
    { icon: PackageX, label: "Stock bas", value: d.low_stock, to: "/dashboard?espace=vendeur&onglet=produits", alert: d.low_stock > 0 },
    { icon: Eye, label: "Vues aujourd'hui", value: d.views_today, to: "/dashboard?espace=vendeur&onglet=produits", alert: false },
  ];
  return (
    <Card className="overflow-hidden"><CardContent className="space-y-4 p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Aujourd'hui</p>
          <p className="font-display text-3xl font-bold">{f(d.revenue_today)} F</p>
          <p className="flex items-center gap-1 text-sm text-muted-foreground">
            {d.sales_today} vente(s)
            {diff !== null && <span className={`ml-1 inline-flex items-center gap-0.5 font-medium ${diff >= 0 ? "text-emerald-600" : "text-destructive"}`}>{diff >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}{diff > 0 ? "+" : ""}{diff} % vs hier</span>}
          </p>
        </div>
        <div className="text-right">
          <Link to="/wallet" className="inline-flex items-center gap-1 text-sm font-medium text-primary"><Wallet className="h-4 w-4" />{f(d.balance)} F</Link>
          {user && <div className="mt-1"><TrustBadge userId={user.id} /></div>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map((t) => (
          <Link key={t.label} to={t.to} className={`rounded-xl border p-3 transition hover:border-primary/40 ${t.alert ? "border-amber-500/40 bg-amber-500/[0.06]" : "border-foreground/10"}`}>
            <t.icon className={`mb-1 h-4 w-4 ${t.alert ? "text-amber-600" : "text-muted-foreground"}`} />
            <p className="text-xl font-bold">{t.value}</p>
            <p className="text-xs text-muted-foreground">{t.label}</p>
          </Link>
        ))}
      </div>
    </CardContent></Card>
  );
}
