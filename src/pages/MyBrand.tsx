// "Ma marque et mes documents": logo, colours, template and texts used on invoices, quotes,
// receipts, tickets and the public page — for sellers, providers, freelances and recruiters.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useSpaces } from "@/hooks/useSpaces";
import { uploadFile } from "@/lib/upload";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { DEFAULT_BRAND, FONTS, TEMPLATES, type Brand } from "@/lib/brand";
import PageShell from "@/components/layout/PageShell";
import DocumentFrame from "@/components/documents/DocumentFrame";
import { SpaceLocked } from "@/components/spaces/SpaceAccess";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { ImagePlus, Loader2, X } from "lucide-react";

const PALETTES = [["#F5B301", "#14532D"], ["#0F766E", "#134E4A"], ["#1D4ED8", "#0F172A"], ["#B91C1C", "#451A03"], ["#7C3AED", "#1E1B4B"], ["#111827", "#B45309"]];

export default function MyBrand() {
  const { user } = useAuth();
  const sp = useSpaces();
  const [b, setB] = useState<Brand | null>(null);
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState<string | null>(null);
  const [preview, setPreview] = useState<"facture" | "devis" | "recu">("facture");

  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase.from("brand_profiles").select("*").eq("user_id", user.id).maybeSingle();
      if (data) return setB(data as Brand);
      const [{ data: shop }, { data: prof }] = await Promise.all([
        supabase.from("shops").select("name, logo_url, theme_color, tagline, vat_number").eq("owner_id", user.id).maybeSingle(),
        supabase.from("profiles").select("full_name").eq("user_id", user.id).maybeSingle(),
      ]);
      setB({ ...DEFAULT_BRAND(user.id), display_name: shop?.name ?? prof?.full_name ?? null, logo_url: shop?.logo_url ?? null,
        primary_color: /^#[0-9a-f]{6}$/i.test(shop?.theme_color ?? "") ? shop!.theme_color! : "#F5B301", tagline: shop?.tagline ?? null,
        legal_ids: shop?.vat_number ? `N° fiscal : ${shop.vat_number}` : null });
    })();
  }, [user]);

  const set = <K extends keyof Brand>(k: K, v: Brand[K]) => setB((x) => (x ? { ...x, [k]: v } : x));
  const upload = async (k: "logo_url" | "signature_url", f?: File) => {
    if (!user || !f) return;
    setUp(k);
    try { set(k, await uploadFile("product-media", user.id, f)); } catch { toast.error("Envoi de l'image impossible"); } finally { setUp(null); }
  };
  const save = async () => {
    if (!b) return;
    setBusy(true);
    const { error } = await supabase.from("brand_profiles").upsert({ ...b, display_name: b.display_name?.trim() || null, updated_at: new Date().toISOString() });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    toast.success("Votre marque est enregistrée : elle s'applique à tous vos documents");
  };

  if (!user || sp.loading || !b) return <PageShell title="Ma marque et mes documents"><div /></PageShell>;
  if (!(["seller", "provider", "freelance", "employer"] as const).some((r) => sp.has(r))) return <PageShell title="Ma marque et mes documents"><SpaceLocked feature="publish" /></PageShell>;

  const img = (k: "logo_url" | "signature_url", label: string) => (
    <div>
      <Label>{label}</Label>
      <div className="mt-1 flex items-center gap-2">
        {b[k] ? <span className="relative flex h-16 w-24 items-center justify-center rounded-lg border bg-white p-1"><img loading="lazy" decoding="async" src={b[k]!} alt="" className="max-h-full max-w-full object-contain" />
          <button type="button" aria-label="Retirer" onClick={() => set(k, null)} className="absolute -right-2 -top-2 rounded-full bg-background p-0.5 shadow"><X className="h-3 w-3" /></button></span> : null}
        <label className="flex h-16 cursor-pointer items-center gap-1 rounded-lg border border-dashed px-3 text-xs text-muted-foreground hover:border-primary/50">
          {up === k ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}{b[k] ? "Changer" : "Ajouter"}
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => upload(k, e.target.files?.[0])} />
        </label>
      </div>
    </div>
  );

  const name = b.display_name || "Votre entreprise";
  return (
    <PageShell wide title="Ma marque et mes documents" description="Votre logo, vos couleurs et votre modèle sur vos factures, devis, reçus et tickets.">
      <div className="grid gap-4 lg:grid-cols-[420px_1fr] lg:items-start">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Personnalisation</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div><Label htmlFor="br-name">Nom affiché</Label><Input id="br-name" maxLength={80} value={b.display_name ?? ""} onChange={(e) => set("display_name", e.target.value)} /></div>
            <div><Label htmlFor="br-tag">Accroche</Label><Input id="br-tag" maxLength={120} value={b.tagline ?? ""} onChange={(e) => set("tagline", e.target.value || null)} placeholder="Couture sur mesure depuis 2010" /></div>
            <div className="grid grid-cols-2 gap-3">{img("logo_url", "Logo")}{img("signature_url", "Signature / cachet")}</div>
            <div>
              <Label>Couleurs</Label>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                {PALETTES.map(([p, a]) => (
                  <button key={p} type="button" aria-label={`Palette ${p}`} onClick={() => { set("primary_color", p); set("accent_color", a); }}
                    className={`flex h-8 w-12 overflow-hidden rounded-md border-2 ${b.primary_color === p ? "border-foreground" : "border-transparent"}`}>
                    <span className="h-full w-2/3" style={{ background: p }} /><span className="h-full w-1/3" style={{ background: a }} />
                  </button>
                ))}
                <Input type="color" aria-label="Couleur principale" value={b.primary_color} onChange={(e) => set("primary_color", e.target.value)} className="h-8 w-12 p-0.5" />
                <Input type="color" aria-label="Couleur secondaire" value={b.accent_color} onChange={(e) => set("accent_color", e.target.value)} className="h-8 w-12 p-0.5" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label htmlFor="br-tpl">Modèle</Label>
                <select id="br-tpl" value={b.template} onChange={(e) => set("template", e.target.value)} className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                  {Object.entries(TEMPLATES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select></div>
              <div><Label htmlFor="br-font">Police</Label>
                <select id="br-font" value={b.font} onChange={(e) => set("font", e.target.value)} className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                  {Object.entries(FONTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select></div>
            </div>
            <div><Label htmlFor="br-addr">Adresse</Label><Input id="br-addr" maxLength={200} value={b.address ?? ""} onChange={(e) => set("address", e.target.value || null)} placeholder="Bè-Kpota, Lomé" /></div>
            <div><Label htmlFor="br-legal">Mentions légales (RCCM, NIF/IFU…)</Label><Input id="br-legal" maxLength={200} value={b.legal_ids ?? ""} onChange={(e) => set("legal_ids", e.target.value || null)} placeholder="RCCM TG-LOM 2024 B 1234 · NIF 1000123456" /></div>
            <div><Label htmlFor="br-foot">Pied de page des documents</Label><Textarea id="br-foot" rows={2} maxLength={400} value={b.doc_footer ?? ""} onChange={(e) => set("doc_footer", e.target.value || null)} placeholder="Merci pour votre confiance ! Paiement à réception." /></div>
            <div><Label htmlFor="br-terms">Conditions par défaut de vos devis</Label><Textarea id="br-terms" rows={3} maxLength={1500} value={b.quote_terms ?? ""} onChange={(e) => set("quote_terms", e.target.value || null)} placeholder="Acompte de 30 % à l'acceptation, garantie 3 mois…" /></div>
            <Button className="w-full" onClick={save} disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer ma marque"}</Button>
            <p className="text-xs text-muted-foreground">Une petite mention « Édité avec MIYASHI » figure en bas de chaque document. Pas de numéro de téléphone ni d'e-mail dans les textes libres : vos clients vous écrivent sur MIYASHI.</p>
          </CardContent>
        </Card>
        <div className="space-y-3">
          <div className="flex gap-2">{([["facture", "Facture"], ["devis", "Devis"], ["recu", "Reçu"]] as const).map(([k, l]) => <Button key={k} size="sm" variant={preview === k ? "default" : "outline"} onClick={() => setPreview(k)}>{l}</Button>)}</div>
          <div className="rounded-2xl bg-muted/40 p-3 sm:p-6">
            <DocumentFrame brand={preview === "recu" ? { ...b, template: "compact" } : b} name={name} title={preview === "facture" ? "FACTURE" : preview === "devis" ? "DEVIS" : "REÇU"}
              meta={<p className="text-xs opacity-80">N° {preview === "devis" ? "DV-2026-0012" : preview === "recu" ? "K7M2QX" : "MY-2026-000123"} · {new Date().toLocaleDateString("fr-FR")}</p>}>
              <p className="mb-3 text-xs uppercase text-neutral-500">Client : Afi K.</p>
              <table className="w-full text-sm">
                <tbody>
                  {[["Robe en pagne wax", 1, 15000], ["Retouche ourlet", 2, 1500]].map(([l, q, p]) => (
                    <tr key={String(l)} className="border-b border-neutral-100"><td className="py-2">{l}</td><td className="py-2 text-right">{q} × {fcfa(Number(p))}</td><td className="py-2 text-right">{fcfa(Number(q) * Number(p))}</td></tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 flex justify-between border-t pt-2 font-bold" style={{ color: b.accent_color }}><span>Total</span><span>{fcfa(18000)}</span></p>
              {preview === "devis" && b.quote_terms && <p className="mt-3 whitespace-pre-line text-xs text-neutral-600">{b.quote_terms}</p>}
            </DocumentFrame>
          </div>
        </div>
      </div>
    </PageShell>
  );
}
