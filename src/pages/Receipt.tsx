// Printable receipt of a till sale, opened from its QR code: /recu/<code>.
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { fcfa } from "@/lib/prefs";
import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";

type R = { code: string; items: { label: string; qty: number; unit_price: number }[]; total: number; payment_method: string; sold_at: string;
  shop: { name: string | null; slug: string | null; city: string | null; vat_number: string | null } };
const METHOD: Record<string, string> = { cash: "Espèces", mobile_money: "Mobile money", card: "Carte", other: "Autre" };

export default function Receipt() {
  const { code } = useParams();
  const [r, setR] = useState<R | null | undefined>(undefined);
  useEffect(() => { supabase.rpc("get_receipt", { p_code: code ?? "" }).then(({ data }) => setR((data as R) ?? null)); }, [code]);
  if (r === undefined) return <p className="p-10 text-center text-muted-foreground">Chargement…</p>;
  if (r === null) return <div className="p-10 text-center"><p className="font-semibold">Reçu introuvable</p><Link to="/" className="text-primary underline">MIYASHI</Link></div>;
  return (
    <div className="min-h-screen bg-muted/40 px-4 py-8 print:bg-white print:p-0">
      <div className="mx-auto max-w-sm rounded-xl bg-white p-6 font-mono text-sm text-neutral-900 shadow print:shadow-none">
        <p className="text-center text-lg font-bold">{r.shop.name ?? "Boutique"}</p>
        {r.shop.city && <p className="text-center">{r.shop.city}</p>}
        {r.shop.vat_number && <p className="text-center">N° fiscal : {r.shop.vat_number}</p>}
        <p className="mt-2 text-center">{new Date(r.sold_at).toLocaleString("fr-FR")}</p>
        <p className="text-center">Reçu {r.code}</p>
        <hr className="my-3 border-dashed border-neutral-400" />
        {r.items.map((it, i) => (
          <div key={i} className="flex justify-between gap-2"><span>{it.qty} × {it.label}</span><span>{fcfa(Math.round(it.qty * it.unit_price))}</span></div>
        ))}
        <hr className="my-3 border-dashed border-neutral-400" />
        <div className="flex justify-between text-base font-bold"><span>TOTAL</span><span>{fcfa(r.total)}</span></div>
        <p>Payé : {METHOD[r.payment_method] ?? r.payment_method}</p>
        <p className="mt-4 text-center text-xs">Merci de votre visite ! Retrouvez la boutique sur MIYASHI{r.shop.slug ? ` : /b/${r.shop.slug}` : ""}</p>
      </div>
      <div className="mt-4 text-center print:hidden"><Button onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Imprimer</Button></div>
    </div>
  );
}
