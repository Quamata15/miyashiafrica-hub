// Search engines and ads: Google / Meta IDs, ownership codes, product feeds, landing pages and the steps to follow.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { errMsg } from "@/lib/ai";
import { ID_FORMAT } from "@/lib/tracking";
import { COUNTRIES } from "../../../api/_places.js";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Check, Copy, ExternalLink, Loader2 } from "lucide-react";

const FIELDS: { key: string; label: string; placeholder: string; check?: RegExp; help: string }[] = [
  { key: "tracking_ga4_id", label: "Google Analytics 4 — ID de mesure", placeholder: "G-XXXXXXXXXX", check: ID_FORMAT.ga4, help: "Analytics > Administration > Flux de données > Web." },
  { key: "tracking_google_ads_id", label: "Google Ads — ID de conversion", placeholder: "AW-123456789", check: ID_FORMAT.googleAds, help: "Google Ads > Objectifs > Conversions > Configuration de la balise." },
  { key: "tracking_google_ads_purchase_label", label: "Google Ads — libellé « Achat »", placeholder: "AbCdEfGhIj", check: ID_FORMAT.adsPurchaseLabel, help: "La partie après « / » dans send_to de la conversion Achat." },
  { key: "tracking_google_ads_lead_label", label: "Google Ads — libellé « Inscription »", placeholder: "KlMnOpQrSt", check: ID_FORMAT.adsLeadLabel, help: "Conversion Inscription (facultatif)." },
  { key: "tracking_meta_pixel_id", label: "Meta Pixel (Facebook, Instagram)", placeholder: "123456789012345", check: ID_FORMAT.metaPixel, help: "Gestionnaire d'événements Meta > Sources de données > ID du pixel." },
  { key: "seo_google_verification", label: "Google Search Console — fichier de validation", placeholder: "google1234abcd5678ef90.html", check: /^google[a-z0-9]{8,40}(\.html)?$/, help: "Search Console > Ajouter une propriété > Préfixe d'URL > Fichier HTML : copiez le nom du fichier." },
  { key: "seo_bing_verification", label: "Bing Webmaster Tools — code BingSiteAuth", placeholder: "0123456789ABCDEF0123456789ABCDEF", check: /^[A-F0-9]{16,64}$/, help: "Bing Webmaster > Ajouter un site > Fichier XML : le code entre <user> et </user>." },
];

export default function AdminSeo() {
  const [values, setValues] = useState<Record<string, string>>({});
  const [indexnow, setIndexnow] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  const site = window.location.origin;

  useEffect(() => {
    supabase.from("platform_settings").select("key, value").or("key.like.tracking_%,key.like.seo_%").then(({ data }) => {
      const v: Record<string, string> = {};
      for (const r of data ?? []) v[r.key] = typeof r.value === "string" ? r.value : "";
      setValues(v);
      setIndexnow(v.seo_indexnow_key ?? "");
    });
  }, []);

  const save = async () => {
    for (const f of FIELDS) {
      const v = (values[f.key] ?? "").trim();
      if (v && f.check && !f.check.test(v)) return toast.error(`${f.label} : format attendu ${f.placeholder}`);
    }
    setBusy(true);
    try {
      for (const f of FIELDS) {
        const { error } = await supabase.from("platform_settings").update({ value: (values[f.key] ?? "").trim(), updated_at: new Date().toISOString() }).eq("key", f.key);
        if (error) throw error;
      }
      toast.success("Enregistré : les balises s'activent pour les visiteurs qui acceptent les cookies concernés");
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  const copy = (text: string) => { void navigator.clipboard?.writeText(text); setCopied(text); setTimeout(() => setCopied(""), 1500); };
  const Url = ({ href }: { href: string }) => (
    <div className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-xs">
      <code className="min-w-0 flex-1 truncate">{href}</code>
      <button type="button" onClick={() => copy(href)} aria-label="Copier" className="text-muted-foreground hover:text-foreground">{copied === href ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}</button>
      <a href={href} target="_blank" rel="noreferrer" aria-label="Ouvrir" className="text-muted-foreground hover:text-foreground"><ExternalLink className="h-4 w-4" /></a>
    </div>
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-lg">Balises Google et Meta</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Collez les identifiants de vos comptes. Rien n'est chargé chez un visiteur qui n'a pas accepté les cookies « Mesure d'audience » (Analytics) ou
            « Publicité » (Google Ads, Meta). Événements envoyés : page vue, produit vu, ajout au panier, paiement commencé, achat, inscription, recherche, candidature livreur ou point relais.
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            {FIELDS.map((f) => {
              const v = values[f.key] ?? "";
              const bad = !!v.trim() && !!f.check && !f.check.test(v.trim());
              return (
                <div key={f.key} className="space-y-1">
                  <Label htmlFor={f.key} className="text-xs">{f.label}</Label>
                  <Input id={f.key} value={v} placeholder={f.placeholder} aria-invalid={bad} className={bad ? "border-destructive" : ""}
                    onChange={(e) => setValues((s) => ({ ...s, [f.key]: e.target.value }))} />
                  <p className={`text-[11px] ${bad ? "text-destructive" : "text-muted-foreground"}`}>{bad ? `Format attendu : ${f.placeholder}` : f.help}</p>
                </div>
              );
            })}
          </div>
          <Button onClick={save} disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Enregistrer</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-lg">Flux produits (Google Shopping, catalogue Meta)</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="text-muted-foreground">Mis à jour automatiquement toutes les 30 minutes. Dans Google Merchant Center : Produits &gt; Flux &gt; Récupération programmée. Dans Meta Commerce Manager : Catalogue &gt; Sources de données &gt; Flux programmé.</p>
          <Url href={`${site}/feeds/produits.xml`} />
          <details>
            <summary className="cursor-pointer text-sm text-primary">Un flux par pays</summary>
            <div className="mt-2 space-y-2">{COUNTRIES.map((c) => <div key={c.slug}><p className="mb-1 text-xs font-medium">{c.name}</p><Url href={`${site}/feeds/produits-${c.slug}.xml`} /></div>)}</div>
          </details>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-lg">Moteurs de recherche</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="font-medium">Plan du site (à déclarer dans Google Search Console et Bing Webmaster Tools)</p>
          <Url href={`${site}/sitemap.xml`} />
          <p className="font-medium">Pages d'atterrissage par pays, ville et catégorie (pour vos annonces et le référencement local)</p>
          <div className="grid gap-2 md:grid-cols-2">
            <Url href={`${site}/marche/togo`} />
            <Url href={`${site}/marche/lome/mode-textile`} />
          </div>
          {indexnow && <><p className="font-medium">Clé IndexNow (Bing, Yandex) — fichier publié automatiquement</p><Url href={`${site}/${indexnow}.txt`} /></>}
          <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>Google Search Console : ajoutez la propriété, choisissez « Fichier HTML », collez le nom du fichier ci-dessus, enregistrez puis cliquez « Valider ».</li>
            <li>Déclarez le plan du site, puis demandez l'indexation de l'accueil et de /marche/togo.</li>
            <li>Créez la fiche Google Business Profile de MIYASHI à Lomé (adresse, horaires, photos) : c'est elle qui fait apparaître MIYASHI sur Maps et dans les recherches locales.</li>
            <li>Bing Webmaster Tools : importez le site depuis Search Console (le plus simple) ou utilisez le code BingSiteAuth.</li>
            <li>Merchant Center et Meta Commerce Manager : ajoutez le flux produits pour les annonces Shopping et les annonces catalogue.</li>
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
