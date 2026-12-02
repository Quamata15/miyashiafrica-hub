// Personal AI assistant of a seller, provider or freelancer: on/off, tone, instructions, FAQ,
// delivery note, a test box (works before subscribing) and the monthly quota.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { aiAssist, errMsg } from "@/lib/ai";
import { linkify } from "@/lib/assistant";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Bot, FlaskConical, Loader2, Plus, Send, X } from "lucide-react";

type Faq = { q: string; a: string };
export type AssistantStatus = { eligible: boolean; products: number; services: number; shop: { name: string; slug: string } | null; quota: number; used: number; enabled: boolean; configured: boolean };

export function useAssistantStatus() {
  const { user } = useAuth();
  const [s, setS] = useState<AssistantStatus | null>(null);
  const load = useCallback(() => { if (user) supabase.rpc("my_assistant_status").then(({ data }) => setS(data as unknown as AssistantStatus)); }, [user]);
  useEffect(load, [load]);
  return [s, load] as const;
}

export default function AssistantSettings({ status: given, onSaved }: { status?: AssistantStatus | null; onSaved?: () => void }) {
  const { user } = useAuth();
  const [own, reload] = useAssistantStatus();
  const status = given ?? own;
  const [enabled, setEnabled] = useState(false);
  const [tone, setTone] = useState("chaleureux");
  const [instructions, setInstructions] = useState("");
  const [delivery, setDelivery] = useState("");
  const [faq, setFaq] = useState<Faq[]>([]);
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState("");
  const [preview, setPreview] = useState<{ q: string; reply?: string; error?: string } | null>(null);

  useEffect(() => {
    if (!user) return;
    supabase.from("shop_assistants").select("*").eq("owner_id", user.id).maybeSingle().then(({ data }) => {
      if (!data) return;
      setEnabled(data.enabled); setTone(data.tone); setInstructions(data.instructions ?? ""); setDelivery(data.delivery_note ?? "");
      setFaq(Array.isArray(data.faq) ? (data.faq as Faq[]) : []);
    });
  }, [user]);

  const cleanFaq = () => faq.filter((f) => f.q.trim() && f.a.trim()).slice(0, 30);
  const save = async () => {
    if (!user) return;
    setBusy(true);
    const { error } = await supabase.from("shop_assistants").upsert({
      owner_id: user.id, enabled, tone, instructions: instructions.trim() || null, delivery_note: delivery.trim() || null,
      faq: cleanFaq(), updated_at: new Date().toISOString(),
    });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    toast.success(enabled ? "Assistant activé : il répond à vos clients dans la messagerie" : "Réglages enregistrés");
    reload(); onSaved?.();
  };

  const test = async (q = question) => {
    if (!q.trim()) return;
    setPreview({ q });
    try {
      const r = await aiAssist<{ reply: string }>("assistant_preview", { question: q, settings: { tone, instructions, delivery_note: delivery, faq: cleanFaq() } });
      setPreview({ q, reply: r.reply });
    } catch (e) { setPreview({ q, error: (e as Error).message }); }
  };

  const quota = status?.quota ?? 0;
  const used = status?.used ?? 0;
  const catalogue = (status?.products ?? 0) + (status?.services ?? 0);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px] lg:items-start">
      <Card>
        <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><Bot className="h-5 w-5 text-primary" />Réglages de mon assistant</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border p-3">
            <div><p className="font-medium">Répondre automatiquement à mes clients</p><p className="text-xs text-muted-foreground">Dans la messagerie, 24 h/24, avec votre catalogue, vos prix et vos horaires.</p></div>
            <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Activer l'assistant" disabled={quota === 0 && !enabled} />
          </div>
          {quota === 0 && (
            <p className="rounded-xl bg-primary/10 p-3 text-sm">Pour l'activer auprès de vos clients, ajoutez l'option <strong>Assistant IA</strong> (500 réponses par mois) ou la formule <strong>Business</strong>. Vous pouvez le régler et le tester dès maintenant.{" "}
              <Link to="/formules" className="font-medium text-primary underline">Voir les formules</Link></p>
          )}
          <div>
            <Label>Ton des réponses</Label>
            <div className="mt-1 flex flex-wrap gap-2">
              {[["chaleureux", "Chaleureux"], ["professionnel", "Professionnel"], ["bref", "Très bref"]].map(([k, l]) => (
                <button key={k} type="button" onClick={() => setTone(k)} aria-pressed={tone === k} className={`rounded-full border px-3 py-1 text-sm ${tone === k ? "border-primary bg-primary/10 font-medium" : ""}`}>{l}</button>
              ))}
            </div>
          </div>
          <div><Label htmlFor="as-ins">Consignes (facultatif)</Label><Textarea id="as-ins" rows={3} maxLength={2000} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Ex. : proposez toujours la boisson avec le plat ; pas de remise au-delà de 5 % ; commandes traiteur 48 h à l'avance." /></div>
          <div><Label htmlFor="as-del">Livraison et retrait (facultatif)</Label><Input id="as-del" maxLength={500} value={delivery} onChange={(e) => setDelivery(e.target.value)} placeholder="Ex. : livraison dans tout Lomé en 1 h ; retrait possible à Bè." /></div>
          <div className="space-y-2">
            <Label>Questions fréquentes</Label>
            {faq.map((f, i) => (
              <div key={i} className="flex gap-2">
                <div className="grid flex-1 gap-1 sm:grid-cols-2">
                  <Input placeholder="Question" aria-label={`Question ${i + 1}`} value={f.q} onChange={(e) => setFaq(faq.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} />
                  <Input placeholder="Réponse" aria-label={`Réponse ${i + 1}`} value={f.a} onChange={(e) => setFaq(faq.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} />
                </div>
                <Button size="icon" variant="ghost" aria-label="Retirer" onClick={() => setFaq(faq.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
              </div>
            ))}
            {faq.length < 30 && <Button size="sm" variant="outline" onClick={() => setFaq([...faq, { q: "", a: "" }])}><Plus className="mr-1 h-4 w-4" />Ajouter une question</Button>}
          </div>
          <Button onClick={save} disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</Button>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card className="border-primary/30">
          <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><FlaskConical className="h-4 w-4 text-primary" />Tester mon assistant</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            {catalogue === 0 ? (
              <p className="text-muted-foreground">Ajoutez d'abord un produit ou un service : l'assistant répond à partir de votre catalogue.</p>
            ) : (<>
              <p className="text-muted-foreground">Écrivez comme un client. Le test utilise les réglages à l'écran, même non enregistrés.</p>
              <div className="flex flex-wrap gap-1.5">
                {["Bonjour, c'est disponible ?", "Vous livrez à Kara ?", "Quel est votre meilleur prix ?"].map((q) => (
                  <button key={q} type="button" onClick={() => { setQuestion(q); test(q); }} className="rounded-full border px-2.5 py-1 text-xs hover:border-primary">{q}</button>
                ))}
              </div>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); test(); }}>
                <Input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={600} placeholder="Question d'un client" aria-label="Question d'un client" />
                <Button type="submit" size="icon" disabled={!question.trim() || (!!preview && !preview.reply && !preview.error)} aria-label="Tester"><Send className="h-4 w-4" /></Button>
              </form>
              {preview && (
                <div className="space-y-2 rounded-xl bg-muted/50 p-3">
                  <p className="text-xs"><span className="font-semibold">Client :</span> {preview.q}</p>
                  {!preview.reply && !preview.error ? <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />L'assistant écrit…</p>
                    : preview.error ? <p className="text-xs text-destructive">{preview.error}</p>
                      : <div className="whitespace-pre-line rounded-lg bg-background p-2.5 text-sm"><Badge variant="secondary" className="mb-1 text-[10px]">Assistant</Badge><br />
                        {linkify(preview.reply ?? "").map((x, i) => x.href ? <a key={i} href={x.href} target="_blank" rel="noopener noreferrer" className="text-primary underline">{x.t}</a> : <span key={i}>{x.t}</span>)}</div>}
                </div>
              )}
            </>)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Ce mois-ci</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            {quota > 0 ? (<>
              <p><strong>{used}</strong> / {quota} réponses</p>
              <Progress value={Math.min(100, (used / quota) * 100)} />
            </>) : <p className="rounded-lg bg-muted/60 p-2.5 text-muted-foreground">Option Assistant IA non active : aucune réponse automatique envoyée à vos clients.</p>}
            <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
              <li>Il répond seulement avec vos informations : il n'invente ni prix ni stock.</li>
              <li>Il propose un lien de commande ou de réservation : le paiement reste sur MIYASHI.</li>
              <li>Quand vous écrivez vous-même, il se met en pause 2 h dans cette conversation.</li>
              <li>Réclamations et cas particuliers : il vous passe la main et vous prévient.</li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
