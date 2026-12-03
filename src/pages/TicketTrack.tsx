// Public follow-up of a drop-off ticket: /ticket/<code>. No customer data is shown.
import { useBrand } from "@/lib/brand";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { fcfa } from "@/lib/prefs";
import { errMsg } from "@/lib/ai";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Bell, CheckCircle2, Circle, Printer } from "lucide-react";

type Tk = { owner_id?: string; code: string; status: string; items: { label: string; qty: number; unit_price: number }[]; total: number; paid: boolean; due_at: string | null; created_at: string;
  history: { status: string; at: string }[]; shop: { name: string | null; slug: string | null; city: string | null }; following: boolean };
const STEPS = [["received", "Déposé"], ["in_progress", "En cours"], ["ready", "Prêt à récupérer"], ["delivered", "Remis"]] as const;

export default function TicketTrack() {
  const { code } = useParams();
  const { user } = useAuth();
  const [t, setT] = useState<Tk | null | undefined>(undefined);
  const load = () => supabase.rpc("track_ticket", { p_code: code ?? "" }).then(({ data }) => setT((data as Tk) ?? null));
  useEffect(() => { load(); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  const brand = useBrand(t?.owner_id);

  const follow = async () => {
    const { error } = await supabase.rpc("follow_ticket", { p_code: code ?? "" });
    if (error) return toast.error(errMsg(error));
    toast.success("Vous serez prévenu quand ce sera prêt"); load();
  };

  if (t === undefined) return <PageShell title="Suivi du ticket"><div /></PageShell>;
  if (t === null) return <PageShell title="Ticket introuvable"><p>Vérifiez le code à 6 caractères.</p></PageShell>;
  const idx = STEPS.findIndex(([k]) => k === t.status);
  return (
    <PageShell title={`Ticket ${t.code}`} description={t.shop.name ?? undefined}>
      <Card className="max-w-lg overflow-hidden border-t-4" style={brand ? { borderTopColor: brand.primary_color } : undefined}><CardContent className="space-y-4 p-5">
        <div className="flex items-center gap-3">
          {brand?.logo_url && <img loading="lazy" decoding="async" src={brand.logo_url} alt="" className="h-12 w-12 rounded-lg bg-white object-contain p-1" />}
          <div>
          {t.shop.slug ? <Link to={`/b/${t.shop.slug}`} className="text-lg font-semibold hover:text-primary">{t.shop.name}</Link> : <p className="text-lg font-semibold">{t.shop.name}</p>}
          </div>
        </div>
        <div>
          <p className="text-sm text-muted-foreground">Déposé le {new Date(t.created_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}{t.due_at ? ` · prévu le ${new Date(t.due_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}` : ""}</p>
        </div>
        {t.status === "cancelled" ? <p className="font-semibold text-destructive">Ticket annulé</p> : (
          <ol className="space-y-2">
            {STEPS.map(([k, l], i) => (
              <li key={k} className={`flex items-center gap-2 ${i <= idx ? "font-medium" : "text-muted-foreground"}`}>
                {i <= idx ? <CheckCircle2 className="h-5 w-5 text-emerald-500" /> : <Circle className="h-5 w-5" />}{l}
                {t.history.find((h) => h.status === k) && <span className="text-xs text-muted-foreground">{new Date(t.history.find((h) => h.status === k)!.at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</span>}
              </li>
            ))}
          </ol>
        )}
        <ul className="border-t pt-3 text-sm">{t.items.map((i, k) => <li key={k} className="flex justify-between"><span>{i.qty} × {i.label}</span><span>{fcfa(i.qty * i.unit_price)}</span></li>)}</ul>
        <p className="flex justify-between font-semibold"><span>Total</span><span>{fcfa(t.total)} {t.paid ? "— payé" : "— à payer au retrait"}</span></p>
        <div className="flex flex-wrap gap-2 print:hidden">
          {user && !t.following && <Button onClick={follow}><Bell className="mr-1 h-4 w-4" />Me prévenir quand c'est prêt</Button>}
          {t.following && <p className="text-sm text-emerald-600">Vous serez prévenu ✅</p>}
          {!user && <Button variant="outline" asChild><Link to="/auth">Se connecter pour être prévenu</Link></Button>}
          <Button variant="ghost" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Imprimer</Button>
        </div>
      </CardContent></Card>
    </PageShell>
  );
}
