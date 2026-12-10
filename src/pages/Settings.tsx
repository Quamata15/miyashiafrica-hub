// Preferences and privacy: currency (#5), notification channels (#36 #38), translation language (#45),
// data saver (#50), data export and cookies (#48).
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePrefs } from "@/lib/prefs";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Download, Loader2 } from "lucide-react";
import { resetCookieConsent } from "@/components/layout/CookieConsent";
import { MfaSettings } from "@/components/security/Mfa";
import { LOCAL_LANGS, useT, type Lang } from "@/lib/i18n";
import { readDisplay, writeDisplay } from "@/lib/display";

const LANGS: [string, string][] = [["fr", "Français"], ["en", "Anglais"], ["ee", "Éwé"], ["fon", "Fon"], ["yo", "Yoruba"], ["ha", "Haoussa"], ["wo", "Wolof"], ["tw", "Twi"], ["bm", "Bambara"], ["pt", "Portugais"]];

export default function Settings() {
  const { user } = useAuth();
  const { currency, currencies, setCurrency, dataSaver, setDataSaver } = usePrefs();
  const { lang: uiLang, setLang: setUiLang } = useT();
  const [p, setP] = useState({ email_notifications: true, whatsapp_notifications: false, whatsapp_number: "", language: "fr", sms_notifications: false });
  const [exporting, setExporting] = useState(false);
  const [display, setDisplay] = useState(readDisplay);
  const [notify, setNotify] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!user) return;
    supabase.from("user_preferences").select("notify_prefs").eq("user_id", user.id).maybeSingle()
      .then(({ data }) => setNotify((data?.notify_prefs as Record<string, boolean>) ?? {}));
  }, [user]);
  const saveNotify = async (k: string, v: boolean) => {
    if (!user) return;
    const next = { ...notify, [k]: v };
    setNotify(next);
    const { data } = await supabase.from("user_preferences").update({ notify_prefs: next }).eq("user_id", user.id).select("id");
    if (!data?.length) await supabase.from("user_preferences").insert({ user_id: user.id, notify_prefs: next });
    toast.success("Préférence enregistrée");
  };

  useEffect(() => {
    if (!user) return;
    supabase.from("user_preferences").select("email_notifications, whatsapp_notifications, whatsapp_number, language, sms_notifications").eq("user_id", user.id).maybeSingle()
      .then(({ data }) => data && setP({ email_notifications: data.email_notifications, whatsapp_notifications: data.whatsapp_notifications, whatsapp_number: data.whatsapp_number ?? "", language: data.language, sms_notifications: data.sms_notifications }));
  }, [user]);

  const save = async (patch: Partial<typeof p>) => {
    if (!user) return;
    const next = { ...p, ...patch };
    setP(next);
    if (patch.language) { try { localStorage.setItem("miyashi_lang", patch.language); } catch { /* ignore */ } }
    const { data } = await supabase.from("user_preferences").update(patch).eq("user_id", user.id).select("id");
    if (!data?.length) await supabase.from("user_preferences").insert({ user_id: user.id, ...patch });
    toast.success("Préférence enregistrée");
  };

  const exportData = async () => {
    setExporting(true);
    const { data, error } = await supabase.rpc("export_my_data_v2");
    setExporting(false);
    if (error) return toast.error("Export impossible");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = `miyashi-mes-donnees-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  return (
    <PageShell title="Préférences et confidentialité" wide>
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="space-y-4 min-w-0">
        <Card><CardHeader className="pb-3"><CardTitle className="text-lg">Affichage</CardTitle></CardHeader><CardContent className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
          <div><Label htmlFor="ui-lang">Langue du site</Label>
            <select id="ui-lang" value={uiLang} onChange={(e) => setUiLang(e.target.value as Lang)} className="w-full h-10 rounded-xl border border-foreground/10 bg-foreground/[0.04] px-3 mt-1 text-sm">
              <option value="fr">Français</option><option value="en">English (menus et accueil)</option>
              {LOCAL_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label} — en cours de traduction</option>)}
            </select>
            {!["fr", "en"].includes(uiLang) && <p className="text-xs text-muted-foreground mt-1">Les mots pas encore traduits restent en français. Vous parlez cette langue ? Proposez vos corrections au support.</p>}</div>
          <div><Label htmlFor="cur">Afficher aussi les prix en</Label>
            <select id="cur" value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full h-10 rounded-xl border border-foreground/10 bg-foreground/[0.04] px-3 mt-1 text-sm">
              {currencies.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.symbol})</option>)}
            </select>
            <p className="text-xs text-muted-foreground mt-1">Les paiements restent en FCFA ; l'équivalent est indicatif.</p></div>
          </div>
          <label className="flex items-center justify-between gap-4"><span><span className="font-medium block">Mode économie de données</span><span className="text-sm text-muted-foreground">Images plus légères, pas d'animations. Activé automatiquement sur réseau 2G.</span></span>
            <Switch checked={dataSaver} onCheckedChange={setDataSaver} /></label>
          <label className="flex items-center justify-between gap-4"><span><span className="font-medium block">Gros caractères</span><span className="text-sm text-muted-foreground">Tout le texte du site un peu plus grand.</span></span>
            <Switch checked={display.largeText} onCheckedChange={(v) => setDisplay(writeDisplay({ largeText: v }))} /></label>
          <label className="flex items-center justify-between gap-4"><span><span className="font-medium block">Contraste élevé</span><span className="text-sm text-muted-foreground">Texte plus foncé, bordures et liens bien visibles, en plein soleil aussi.</span></span>
            <Switch checked={display.highContrast} onCheckedChange={(v) => setDisplay(writeDisplay({ highContrast: v }))} /></label>
          <label className="flex items-center justify-between gap-4"><span><span className="font-medium block">Vibrations</span><span className="text-sm text-muted-foreground">Une courte vibration quand une action réussit ou échoue.</span></span>
            <Switch checked={display.haptics} onCheckedChange={(v) => setDisplay(writeDisplay({ haptics: v }))} /></label>
          <label className="flex items-center justify-between gap-4"><span><span className="font-medium block">Sons discrets</span><span className="text-sm text-muted-foreground">Petit son de confirmation (paiement, commande).</span></span>
            <Switch checked={display.sound} onCheckedChange={(v) => setDisplay(writeDisplay({ sound: v }))} /></label>
          <div><Label htmlFor="lang">Langue de traduction des messages</Label>
            <select id="lang" value={p.language} onChange={(e) => save({ language: e.target.value })} className="w-full h-10 rounded-xl border border-foreground/10 bg-foreground/[0.04] px-3 mt-1 text-sm">{LANGS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <p className="text-xs text-muted-foreground mt-1">Le bouton « Traduire » de la messagerie traduit dans cette langue.</p></div>
        </CardContent></Card>

        <Card><CardHeader className="pb-3"><CardTitle className="text-lg">Notifications</CardTitle></CardHeader><CardContent className="space-y-3">
          <label className="flex items-center justify-between gap-4"><span><span className="font-medium block">Par e-mail</span><span className="text-sm text-muted-foreground">Commandes, paiements, offres, devis, litiges.</span></span>
            <Switch checked={p.email_notifications} onCheckedChange={(v) => save({ email_notifications: v })} /></label>
          <label className="flex items-center justify-between gap-4"><span><span className="font-medium block">Par WhatsApp</span><span className="text-sm text-muted-foreground">Les mêmes alertes sur votre WhatsApp.</span></span>
            <Switch checked={p.whatsapp_notifications} onCheckedChange={(v) => save({ whatsapp_notifications: v })} /></label>
          <label className="flex items-center justify-between gap-4"><span><span className="font-medium block">Par SMS</span><span className="text-sm text-muted-foreground">Seulement les étapes importantes (commande, livreur, tranche d'épargne, devis), au numéro de votre profil.</span></span>
            <Switch checked={!!p.sms_notifications} onCheckedChange={(v) => save({ sms_notifications: v })} /></label>
          <label className="flex items-center justify-between gap-4"><span><span className="font-medium block">Rappels utiles</span><span className="text-sm text-muted-foreground">Panier oublié, avis à laisser, messages sans réponse. Une fois par semaine au plus.</span></span>
            <Switch checked={notify.reminders !== false} onCheckedChange={(v) => saveNotify("reminders", v)} /></label>
          <div className="rounded-xl border border-foreground/10 p-3">
            <p className="mb-2 text-sm font-medium">Notifications sur cet appareil</p>
            {([["push_order", "Commandes et livraisons"], ["push_wallet", "Paiements et portefeuille"], ["push_message", "Messages"], ["push_promo", "Offres et nouveautés"], ["push_security", "Sécurité du compte (toujours active)"]] as const).map(([k, l]) => (
              <label key={k} className="flex items-center justify-between gap-4 py-1 text-sm"><span>{l}</span>
                <Switch checked={k === "push_security" ? true : k === "push_promo" ? notify[k] === true : notify[k] !== false} disabled={k === "push_security"} onCheckedChange={(v) => saveNotify(k, v)} /></label>
            ))}
          </div>
          {p.whatsapp_notifications && (
            <div className="flex gap-2"><Input type="tel" placeholder="+228 90 00 00 00" value={p.whatsapp_number} onChange={(e) => setP({ ...p, whatsapp_number: e.target.value })} aria-label="Numéro WhatsApp" />
              <Button onClick={() => save({ whatsapp_number: p.whatsapp_number })}>Enregistrer</Button></div>
          )}
        </CardContent></Card>

        </div>

        <div className="space-y-4 min-w-0">
        <Card><CardHeader className="pb-3"><CardTitle className="text-lg">Sécurité du compte</CardTitle></CardHeader><CardContent className="space-y-3">
          <Link to="/securite" className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm hover:bg-primary/10">
            <span className="flex-1"><b>Centre de sécurité</b><br /><span className="text-muted-foreground">Clés d'accès, appareils connectés, numéros de retrait, codes de secours, historique.</span></span>
            <span className="font-semibold text-primary">Ouvrir →</span>
          </Link>
          <MfaSettings />
        </CardContent></Card>

        <Card><CardHeader className="pb-3"><CardTitle className="text-lg">Mes données</CardTitle></CardHeader><CardContent className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">Téléchargez tout ce que MIYASHI conserve sur vous : profil, commandes, messages, portefeuille…</p>
            <Button variant="outline" onClick={exportData} disabled={exporting}>{exporting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}Exporter mes données</Button>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">Choix des cookies de mesure d'audience.</p>
            <Button variant="outline" onClick={() => { resetCookieConsent(); toast.message("Vous pouvez refaire votre choix en bas de l'écran"); }}>Modifier mes cookies</Button>
          </div>
          <p className="text-sm text-muted-foreground">Supprimer le compte : <Link to="/profile" className="text-primary underline">Profil → Supprimer mon compte</Link>. Vos droits (accès, effacement, opposition…) : <Link to="/confidentialite#droits" className="text-primary underline">faire une demande</Link>. Documents : <Link to="/terms" className="text-primary underline">conditions</Link> · <Link to="/confidentialite" className="text-primary underline">confidentialité</Link>.</p>
        </CardContent></Card>
        </div>
      </div>
    </PageShell>
  );
}
