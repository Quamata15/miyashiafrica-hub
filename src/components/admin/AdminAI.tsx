// Admin: AI providers, usage, personal assistants, AI features on/off and the platform assistant settings.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { aiAssist, errMsg } from "@/lib/ai";
import { loadPlatformAssistant, openAssistant } from "@/lib/assistant";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Bot, CheckCircle2, CircleAlert, KeyRound, MessageCircle, Sparkles, X } from "lucide-react";

type AiStatus = { claude: boolean; keyed: string[]; free_pool: boolean; available: boolean; personal_data: boolean };
type AiOverview = {
  requests_24h: number; requests_30d: number; users_30d: number; by_action: { action: string; n: number }[]; daily: { day: string; n: number }[];
  assistants_on: number; assistants_total: number; assistant_replies_month: number; subscribers: number;
  flags: { key: string; enabled: boolean; description: string | null }[];
};
type Settings = { assistant_name: string; welcome: string; suggestions: string[]; instructions: string | null; floating_button: boolean };

const ACTIONS: Record<string, string> = {
  support: "Assistant MIYASHI", describe_product: "Rédaction de fiches", image_search: "Recherche par photo", translate: "Traduction",
  assistant_preview: "Tests d'assistants", recruit: "Recrutement (CV, entretiens)",
};
const PROVIDERS: Record<string, string> = { groq: "Groq", gemini: "Google Gemini", mistral: "Mistral", cerebras: "Cerebras", openrouter: "OpenRouter" };
const tip = { background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12, fontSize: 12 };

export default function AdminAI() {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [o, setO] = useState<AiOverview | null>(null);
  const [s, setS] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    supabase.rpc("admin_ai_overview").then(({ data }) => setO(data as unknown as AiOverview));
    supabase.from("platform_ai_settings").select("assistant_name, welcome, suggestions, instructions, floating_button").eq("id", 1).maybeSingle()
      .then(({ data }) => setS(data as Settings | null));
  };
  useEffect(() => {
    load();
    aiAssist<AiStatus>("status", {}).then(setStatus).catch(() => setStatus({ claude: false, keyed: [], free_pool: false, available: false, personal_data: false }));
  }, []);

  const toggle = async (key: string, enabled: boolean) => {
    const { error } = await supabase.from("feature_flags").update({ enabled }).eq("key", key);
    if (error) return toast.error(errMsg(error));
    toast.success(enabled ? "Fonction activée" : "Fonction coupée");
    load(); loadPlatformAssistant(true);
  };
  const save = async () => {
    if (!s) return;
    setBusy(true);
    const { error } = await supabase.from("platform_ai_settings").update({
      assistant_name: s.assistant_name.trim(), welcome: s.welcome.trim(), instructions: s.instructions?.trim() || null,
      suggestions: s.suggestions.map((x) => x.trim()).filter(Boolean).slice(0, 6), floating_button: s.floating_button, updated_at: new Date().toISOString(),
    }).eq("id", 1);
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    toast.success("Assistant MIYASHI mis à jour");
    loadPlatformAssistant(true);
  };

  const level = !status ? null : status.claude ? "claude" : status.keyed.length ? "keyed" : status.available ? "free" : "off";
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><KeyRound className="h-4 w-4 text-primary" />Moteur d'IA</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            {!status ? <Skeleton className="h-20 rounded-xl" /> : (
              <>
                <div className="grid gap-2 sm:grid-cols-3">
                  {[
                    ["Claude (Anthropic)", status.claude, "Meilleure qualité, photos, données personnelles"],
                    ["Fournisseur avec clé", status.keyed.length > 0, status.keyed.map((k) => PROVIDERS[k] ?? k).join(", ") || "Groq, Gemini, Mistral…"],
                    ["Modèles gratuits publics", status.free_pool, "Sans données personnelles, souvent saturés"],
                  ].map(([label, on, hint]) => (
                    <div key={label as string} className={`rounded-xl border p-3 ${on ? "border-emerald-500/40 bg-emerald-500/5" : ""}`}>
                      <p className="flex items-center gap-1.5 font-medium">{on ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <X className="h-4 w-4 text-muted-foreground" />}{label as string}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{hint as string}</p>
                    </div>
                  ))}
                </div>
                {level === "free" || level === "off" ? (
                  <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
                    <p className="flex items-center gap-1.5 font-semibold"><CircleAlert className="h-4 w-4 text-amber-600" />{level === "off" ? "Aucune IA disponible" : "Les assistants fonctionnent en mode dégradé"}</p>
                    <p>Sans clé, les réponses dépendent de services gratuits publics : ils refusent souvent les demandes aux heures chargées, et l'assistant ne peut pas consulter les commandes ni le solde des utilisateurs.</p>
                    <ol className="list-decimal space-y-1 pl-5">
                      <li>Créez une clé chez Anthropic (<b>ANTHROPIC_API_KEY</b>), ou une clé gratuite chez Groq (<b>GROQ_API_KEY</b>) ou Google AI Studio (<b>GEMINI_API_KEY</b>).</li>
                      <li>Dans Supabase : <b>Edge Functions → Secrets</b>, ajoutez-la sous ce nom exact.</li>
                      <li>Revenez ici : l'état se met à jour tout seul, sans redéploiement.</li>
                    </ol>
                    <p className="text-xs text-muted-foreground">Ne collez jamais une clé dans une discussion, un e-mail ou le code.</p>
                  </div>
                ) : (
                  <p className="flex items-center gap-1.5 rounded-xl bg-emerald-500/10 p-3"><CheckCircle2 className="h-4 w-4 text-emerald-600" />IA opérationnelle{status.personal_data ? " : les assistants peuvent utiliser les commandes et le solde de l'utilisateur." : "."}</p>
                )}
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Utilisation</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-2 gap-2 text-sm">
            {!o ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />) : [
              ["Requêtes · 24 h", o.requests_24h], ["Requêtes · 30 j", o.requests_30d], ["Utilisateurs · 30 j", o.users_30d],
              ["Assistants actifs", `${o.assistants_on}/${o.assistants_total}`], ["Réponses clients · mois", o.assistant_replies_month], ["Abonnés IA", o.subscribers],
            ].map(([k, v]) => (
              <div key={k as string} className="rounded-xl bg-muted/50 p-2.5"><p className="font-display text-xl font-bold">{v}</p><p className="text-[11px] text-muted-foreground">{k}</p></div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2"><CardTitle className="text-base">Requêtes IA par jour</CardTitle></CardHeader>
          <CardContent className="h-56 pl-0">
            {o && (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={o.daily.map((d) => ({ ...d, label: d.day.slice(8, 10) + "/" + d.day.slice(5, 7) }))} margin={{ left: 8, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} stroke="hsl(var(--muted-foreground))" tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" width={28} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tip} cursor={{ fill: "hsl(var(--muted) / 0.5)" }} />
                  <Bar dataKey="n" name="Requêtes" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Par fonction · 30 j</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {o?.by_action.map((a) => {
              const max = Math.max(...o.by_action.map((x) => x.n), 1);
              return (
                <div key={a.action}>
                  <div className="flex justify-between"><span>{ACTIONS[a.action] ?? a.action}</span><span className="font-semibold">{a.n}</span></div>
                  <div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${(a.n / max) * 100}%` }} /></div>
                </div>
              );
            })}
            {o && !o.by_action.length && <p className="text-muted-foreground">Pas encore d'utilisation sur 30 jours.</p>}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><Sparkles className="h-4 w-4 text-primary" />Assistant MIYASHI (pour tous les visiteurs)</CardTitle>
            <Button size="sm" variant="outline" onClick={() => openAssistant()}><MessageCircle className="mr-1.5 h-3.5 w-3.5" />Essayer</Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {!s ? <Skeleton className="h-48 rounded-xl" /> : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><Label htmlFor="ai-name">Nom affiché</Label><Input id="ai-name" maxLength={40} value={s.assistant_name} onChange={(e) => setS({ ...s, assistant_name: e.target.value })} /></div>
                  <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm sm:mt-6">
                    <span>Bouton « Une question ? » sur toutes les pages</span>
                    <Switch checked={s.floating_button} onCheckedChange={(v) => setS({ ...s, floating_button: v })} />
                  </label>
                </div>
                <div><Label htmlFor="ai-welcome">Message d'accueil</Label><Textarea id="ai-welcome" rows={2} maxLength={300} value={s.welcome} onChange={(e) => setS({ ...s, welcome: e.target.value })} /></div>
                <div><Label htmlFor="ai-sugg">Questions proposées (une par ligne, 6 au plus)</Label>
                  <Textarea id="ai-sugg" rows={4} value={s.suggestions.join("\n")} onChange={(e) => setS({ ...s, suggestions: e.target.value.split("\n").slice(0, 6) })} /></div>
                <div><Label htmlFor="ai-ins">Consignes internes (non visibles des utilisateurs)</Label>
                  <Textarea id="ai-ins" rows={4} maxLength={3000} value={s.instructions ?? ""} onChange={(e) => setS({ ...s, instructions: e.target.value })}
                    placeholder="Ex. : la livraison est offerte ce mois-ci à Lomé ; les retraits mobile money prennent 24 h ; orientez les entreprises vers la formule Business." /></div>
                <Button onClick={save} disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</Button>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Bot className="h-4 w-4 text-primary" />Fonctions IA</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {o?.flags.map((f) => (
              <label key={f.key} className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2">
                <span><span className="block font-medium">{f.description ?? f.key}</span><span className="font-mono text-[11px] text-muted-foreground">{f.key}</span></span>
                <Switch checked={f.enabled} onCheckedChange={(v) => toggle(f.key, v)} />
              </label>
            ))}
            <div className="rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground">
              <p className="mb-1 font-medium text-foreground">Assistants personnels</p>
              Vendeurs, prestataires et freelances les règlent et les testent depuis la page <b>Assistants IA</b>. Ils répondent aux clients avec l'option Assistant IA ou la formule Business (quotas dans Quotidien → Formules).
            </div>
            <Badge variant="outline">Aucun contenu de conversation n'est conservé ici</Badge>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
