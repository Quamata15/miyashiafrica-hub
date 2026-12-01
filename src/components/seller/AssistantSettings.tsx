// Settings of the shop AI assistant: on/off, tone, instructions, FAQ, delivery note, monthly quota.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import { Bot, Plus, X } from "lucide-react";

type Faq = { q: string; a: string };
type Plan = { ai_quota: number; ai_used: number; plan: { name: string } };

export default function AssistantSettings() {
  const { user } = useAuth();
  const [enabled, setEnabled] = useState(false);
  const [tone, setTone] = useState("chaleureux");
  const [instructions, setInstructions] = useState("");
  const [delivery, setDelivery] = useState("");
  const [faq, setFaq] = useState<Faq[]>([]);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    supabase.from("shop_assistants").select("*").eq("owner_id", user.id).maybeSingle().then(({ data }) => {
      if (!data) return;
      setEnabled(data.enabled); setTone(data.tone); setInstructions(data.instructions ?? ""); setDelivery(data.delivery_note ?? "");
      setFaq(Array.isArray(data.faq) ? (data.faq as Faq[]) : []);
    });
    supabase.rpc("my_plan").then(({ data }) => setPlan(data as Plan));
  }, [user]);

  const save = async () => {
    if (!user) return;
    setBusy(true);
    const { error } = await supabase.from("shop_assistants").upsert({
      owner_id: user.id, enabled, tone, instructions: instructions.trim() || null, delivery_note: delivery.trim() || null,
      faq: faq.filter((f) => f.q.trim() && f.a.trim()).slice(0, 30), updated_at: new Date().toISOString(),
    });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    toast.success(enabled ? "Assistant activé" : "Réglages enregistrés");
  };

  const quota = plan?.ai_quota ?? 0;
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px] lg:items-start">
      <Card>
        <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><Bot className="w-5 h-5 text-primary" />Assistant IA de votre boutique</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border p-3">
            <div><p className="font-medium">Répondre automatiquement à mes clients</p><p className="text-xs text-muted-foreground">Dans la messagerie, 24 h/24, avec votre catalogue, vos prix et vos horaires.</p></div>
            <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Activer l'assistant" disabled={quota === 0 && !enabled} />
          </div>
          {quota === 0 && <p className="rounded-lg bg-primary/10 p-3 text-sm">L'assistant est inclus dans la formule <strong>Business</strong> ou disponible en option. <Link to="/formules" className="font-medium text-primary underline">Voir les formules</Link></p>}
          <div>
            <Label>Ton des réponses</Label>
            <div className="mt-1 flex flex-wrap gap-2">
              {[["chaleureux", "Chaleureux"], ["professionnel", "Professionnel"], ["bref", "Très bref"]].map(([k, l]) => (
                <button key={k} type="button" onClick={() => setTone(k)} className={`rounded-full border px-3 py-1 text-sm ${tone === k ? "border-primary bg-primary/10 font-medium" : ""}`}>{l}</button>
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
                  <Input placeholder="Question" value={f.q} onChange={(e) => setFaq(faq.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} />
                  <Input placeholder="Réponse" value={f.a} onChange={(e) => setFaq(faq.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} />
                </div>
                <Button size="icon" variant="ghost" aria-label="Retirer" onClick={() => setFaq(faq.filter((_, j) => j !== i))}><X className="w-4 h-4" /></Button>
              </div>
            ))}
            {faq.length < 30 && <Button size="sm" variant="outline" onClick={() => setFaq([...faq, { q: "", a: "" }])}><Plus className="w-4 h-4 mr-1" />Ajouter une question</Button>}
          </div>
          <Button onClick={save} disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Ce mois-ci</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p><strong>{plan?.ai_used ?? 0}</strong> / {quota} réponses</p>
          <Progress value={quota ? Math.min(100, ((plan?.ai_used ?? 0) / quota) * 100) : 0} />
          <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
            <li>Il répond seulement avec vos informations : il n'invente ni prix ni stock.</li>
            <li>Il propose un lien de commande ou de réservation : le paiement reste sur MIYASHI.</li>
            <li>Quand vous écrivez vous-même, il se met en pause 2 h dans cette conversation.</li>
            <li>Réclamations et cas particuliers : il vous passe la main et vous prévient.</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
