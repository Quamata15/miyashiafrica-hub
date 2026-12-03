// Business page builder: trade, tagline and sections (about, gallery, FAQ, prices, team…).
import { useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { uploadFile } from "@/lib/upload";
import { errMsg } from "@/lib/ai";
import { TRADES, TRADE_KEYS, SECTION_LABEL, defaultSections, type Section, type Trade } from "@/lib/trades";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ExternalLink, ImagePlus, Loader2, Plus, Share2, Trash2, X } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";

type Shop = Tables<"shops">;

export default function SectionsEditor({ shop, onSaved }: { shop: Shop; onSaved: (s: Shop) => void }) {
  const { user } = useAuth();
  const [trade, setTrade] = useState<Trade>((shop.business_type as Trade) ?? "boutique");
  const [tagline, setTagline] = useState(shop.tagline ?? "");
  const [sections, setSections] = useState<Section[]>(Array.isArray(shop.sections) && (shop.sections as Section[]).length ? (shop.sections as Section[]) : defaultSections(trade));
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<number | null>(null);
  const url = `${window.location.origin}/b/${shop.slug}`;

  const patch = (i: number, p: Partial<Section>) => setSections((s) => s.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const move = (i: number, d: -1 | 1) => setSections((s) => { const n = [...s]; const j = i + d; if (j < 0 || j >= n.length) return s; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const addImage = async (i: number, file?: File) => {
    if (!user || !file) return;
    setUploading(i);
    try { const u = await uploadFile("product-media", user.id, file); patch(i, { images: [...(sections[i].images ?? []), u].slice(0, 12) }); }
    catch { toast.error("Envoi de l'image impossible"); } finally { setUploading(null); }
  };
  const save = async () => {
    setBusy(true);
    const clean = sections.map((s) => ({ ...s, items: s.items?.filter((it) => it.label?.trim() || it.q?.trim()) }));
    const { data, error } = await supabase.from("shops").update({ business_type: trade, tagline: tagline.trim() || null, sections: clean }).eq("id", shop.id).select("*").single();
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    toast.success("Page enregistrée");
    onSaved(data);
  };
  const share = () => {
    const text = `Découvrez ${shop.name} sur MIYASHI : ${url}`;
    if (navigator.share) navigator.share({ title: shop.name, text, url }).catch(() => undefined);
    else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-lg">Votre page en ligne</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <code className="rounded bg-muted px-2 py-1 break-all">{url}</code>
            <Button size="sm" variant="outline" asChild><Link to={`/b/${shop.slug}`} target="_blank"><ExternalLink className="w-4 h-4 mr-1" />Voir</Link></Button>
            <Button size="sm" onClick={share}><Share2 className="w-4 h-4 mr-1" />Partager sur WhatsApp</Button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <Label htmlFor="trade">Votre activité</Label>
              <select id="trade" value={trade} onChange={(e) => setTrade(e.target.value as Trade)} className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                {TRADE_KEYS.map((k) => <option key={k} value={k}>{TRADES[k].label}</option>)}
              </select>
              <p className="mt-1 text-xs text-muted-foreground">{TRADES[trade].hint}</p>
            </div>
            <div>
              <Label htmlFor="tagline">Phrase d'accroche</Label>
              <Input id="tagline" maxLength={120} value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="Ex. : Le meilleur attiéké de Bè, livré chaud" />
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={() => { if (confirm("Remplacer les sections par le modèle de cette activité ?")) setSections(defaultSections(trade)); }}>
            Utiliser le modèle « {TRADES[trade].label} »
          </Button>
        </CardContent>
      </Card>

      {sections.map((s, i) => (
        <Card key={i}>
          <CardContent className="space-y-2 p-4">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm">{SECTION_LABEL[s.type]}</span>
              <div className="ml-auto flex gap-1">
                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Monter" onClick={() => move(i, -1)}><ArrowUp className="w-4 h-4" /></Button>
                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Descendre" onClick={() => move(i, 1)}><ArrowDown className="w-4 h-4" /></Button>
                <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" aria-label="Supprimer la section" onClick={() => setSections((x) => x.filter((_, j) => j !== i))}><Trash2 className="w-4 h-4" /></Button>
              </div>
            </div>
            {!["hours", "map", "reviews"].includes(s.type) && <Input placeholder="Titre" maxLength={80} value={s.title ?? ""} onChange={(e) => patch(i, { title: e.target.value })} />}
            {["about", "cta", "team"].includes(s.type) && <Textarea rows={3} maxLength={1500} placeholder="Texte" value={s.text ?? ""} onChange={(e) => patch(i, { text: e.target.value })} />}
            {["hours", "map", "reviews"].includes(s.type) && <p className="text-xs text-muted-foreground">Rempli automatiquement (horaires et position de la boutique, avis vérifiés).</p>}
            {(s.type === "gallery" || s.type === "team") && (
              <div className="flex flex-wrap gap-2">
                {(s.images ?? []).map((u, k) => (
                  <div key={u} className="relative h-20 w-20 overflow-hidden rounded-lg border">
                    <img loading="lazy" decoding="async" src={u} alt="" className="h-full w-full object-cover" />
                    <button type="button" aria-label="Retirer" onClick={() => patch(i, { images: s.images!.filter((_, j) => j !== k) })} className="absolute right-1 top-1 rounded-full bg-background/80 p-0.5"><X className="h-3 w-3" /></button>
                  </div>
                ))}
                {(s.images?.length ?? 0) < 12 && (
                  <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground hover:border-primary/50">
                    {uploading === i ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}Photo
                    <input type="file" accept="image/*" className="sr-only" onChange={(e) => addImage(i, e.target.files?.[0])} />
                  </label>
                )}
              </div>
            )}
            {(s.type === "faq" || s.type === "services") && (
              <div className="space-y-2">
                {(s.items ?? []).map((it, k) => (
                  <div key={k} className="flex gap-2">
                    {s.type === "faq" ? (
                      <div className="grid flex-1 gap-1 sm:grid-cols-2">
                        <Input placeholder="Question" value={it.q ?? ""} onChange={(e) => patch(i, { items: s.items!.map((x, j) => (j === k ? { ...x, q: e.target.value } : x)) })} />
                        <Input placeholder="Réponse" value={it.a ?? ""} onChange={(e) => patch(i, { items: s.items!.map((x, j) => (j === k ? { ...x, a: e.target.value } : x)) })} />
                      </div>
                    ) : (
                      <Input className="flex-1" placeholder="Ex. : Costume — 3 000 FCFA" value={it.label ?? ""} onChange={(e) => patch(i, { items: s.items!.map((x, j) => (j === k ? { label: e.target.value } : x)) })} />
                    )}
                    <Button size="icon" variant="ghost" aria-label="Retirer la ligne" onClick={() => patch(i, { items: s.items!.filter((_, j) => j !== k) })}><X className="w-4 h-4" /></Button>
                  </div>
                ))}
                <Button size="sm" variant="outline" onClick={() => patch(i, { items: [...(s.items ?? []), {}] })}><Plus className="w-4 h-4 mr-1" />Ajouter une ligne</Button>
              </div>
            )}
          </CardContent>
        </Card>
      ))}

      {sections.length < 12 && (
        <div className="flex flex-wrap gap-2">
          {(Object.keys(SECTION_LABEL) as Section["type"][]).map((t) => (
            <Button key={t} size="sm" variant="outline" onClick={() => setSections((s) => [...s, { type: t, title: ["hours", "map", "reviews"].includes(t) ? undefined : SECTION_LABEL[t], items: ["faq", "services"].includes(t) ? [{}] : undefined }])}>
              <Plus className="w-3.5 h-3.5 mr-1" />{SECTION_LABEL[t]}
            </Button>
          ))}
        </div>
      )}
      <Button onClick={save} disabled={busy} className="w-full sm:w-auto">{busy ? "Enregistrement…" : "Enregistrer la page"}</Button>
      <p className="text-xs text-muted-foreground">Pas de numéro de téléphone, d'e-mail ni de lien WhatsApp dans la page : vos clients vous écrivent et paient sur MIYASHI, c'est ce qui les protège (et vous aussi).</p>
    </div>
  );
}
