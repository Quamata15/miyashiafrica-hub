// Printable quote with the provider's brand: /devis/<id> (provider and client only).
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { fcfa } from "@/lib/prefs";
import { useBrand } from "@/lib/brand";
import DocumentFrame from "@/components/documents/DocumentFrame";
import SEOHead from "@/components/SEOHead";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Printer } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";

type Item = { label: string; qty: number; unit_price: number };
const STATUS: Record<string, string> = { sent: "En attente de réponse", accepted: "Accepté", declined: "Refusé", expired: "Expiré", draft: "Brouillon" };

export default function QuotePrint() {
  const { id } = useParams();
  const [q, setQ] = useState<Tables<"quotes"> | null | undefined>(undefined);
  const [client, setClient] = useState<string | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const brand = useBrand(q?.provider_id);
  useEffect(() => {
    supabase.from("quotes").select("*").eq("id", id ?? "").maybeSingle().then(async ({ data }) => {
      setQ(data ?? null);
      if (!data) return;
      const { data: p } = await supabase.from("profiles_public").select("user_id, full_name, username").in("user_id", [data.client_id, data.provider_id]);
      const n = (u: string) => p?.find((x) => x.user_id === u);
      setClient(n(data.client_id)?.full_name ?? n(data.client_id)?.username ?? null);
      setProvider(n(data.provider_id)?.full_name ?? n(data.provider_id)?.username ?? null);
    });
  }, [id]);

  if (q === undefined || (q && !brand)) return <p className="p-10 text-center text-muted-foreground">Chargement…</p>;
  if (q === null) return <div className="p-10 text-center"><p className="font-semibold">Devis introuvable</p><Link to="/quotes" className="text-primary underline">Mes devis</Link></div>;
  const items = (Array.isArray(q.items) ? q.items : []) as Item[];
  return (
    <div className="min-h-screen bg-muted/40 px-4 py-8 print:bg-white print:p-0">
      <SEOHead title={`Devis — ${q.title}`} description="Devis" noindex />
      <div className="no-print mx-auto mb-4 flex max-w-3xl justify-between gap-2 print:hidden">
        <Button variant="outline" asChild><Link to="/quotes"><ArrowLeft className="mr-2 h-4 w-4" />Mes devis</Link></Button>
        <Button onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />Télécharger en PDF</Button>
      </div>
      <DocumentFrame brand={brand!} name={brand!.display_name || provider || "Prestataire"} title="DEVIS"
        meta={<div className="text-xs opacity-90"><p>N° DV-{q.id.slice(0, 8).toUpperCase()}</p><p>Émis le {new Date(q.created_at).toLocaleDateString("fr-FR")}</p>
          {q.valid_until && <p>Valable jusqu'au {new Date(q.valid_until).toLocaleDateString("fr-FR")}</p>}<p>{STATUS[q.status] ?? q.status}</p></div>}>
        <div className="mb-6 grid gap-4 sm:grid-cols-2">
          <div><p className="text-xs uppercase text-neutral-500">Client</p><p className="font-semibold">{client ?? "—"}</p></div>
          <div><p className="text-xs uppercase text-neutral-500">Objet</p><p className="font-semibold">{q.title}</p>
            <p className="text-xs text-neutral-600">{[q.start_date && `Début : ${new Date(q.start_date).toLocaleDateString("fr-FR")}`, q.duration_days && `${q.duration_days} jour(s)`, q.on_site && q.location && `Sur place : ${q.location}`].filter(Boolean).join(" · ")}</p></div>
        </div>
        <table className="w-full text-sm">
          <thead><tr className="border-b-2 text-left" style={{ borderColor: brand!.primary_color }}><th className="py-2">Désignation</th><th className="py-2 text-right">Qté</th><th className="py-2 text-right">Prix unitaire</th><th className="py-2 text-right">Total</th></tr></thead>
          <tbody>{items.map((it, i) => (
            <tr key={i} className="border-b border-neutral-100"><td className="py-2">{it.label}</td><td className="py-2 text-right">{it.qty}</td><td className="py-2 text-right">{fcfa(it.unit_price)}</td><td className="py-2 text-right">{fcfa(it.qty * it.unit_price)}</td></tr>
          ))}</tbody>
        </table>
        <p className="ml-auto mt-4 flex w-64 justify-between border-t-2 pt-2 text-base font-bold" style={{ borderColor: brand!.primary_color, color: brand!.accent_color }}><span>Total</span><span>{fcfa(q.total)}</span></p>
        {(q.terms || brand!.quote_terms) && <div className="mt-6"><p className="text-xs uppercase text-neutral-500">Conditions</p><p className="whitespace-pre-line text-xs text-neutral-700">{q.terms || brand!.quote_terms}</p></div>}
        {q.notes && <p className="mt-3 whitespace-pre-line text-xs text-neutral-600">{q.notes}</p>}
        <p className="mt-6 text-xs text-neutral-500">Acceptation et paiement sur MIYASHI, depuis la messagerie.</p>
      </DocumentFrame>
    </div>
  );
}
