// Responsible disclosure: anyone can report a security flaw (also listed in /.well-known/security.txt).
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import PageShell from "@/components/layout/PageShell";
import { T } from "@/lib/i18n";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { CheckCircle2, Loader2, ShieldAlert } from "lucide-react";

export default function VulnReport() {
  const [f, setF] = useState({ title: "", details: "", contact: "" });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.rpc("report_vulnerability", { p_title: f.title, p_details: f.details, p_contact: f.contact || undefined });
    setBusy(false);
    if (error) return toast.error(error.message);
    setDone(true);
  };
  return (
    <PageShell title="Signaler une faille de sécurité" description="Vous avez trouvé un problème de sécurité ? Dites-le nous avant d'en parler publiquement.">
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card><CardContent className="p-5">
          {done ? (
            <div className="flex items-start gap-3"><CheckCircle2 className="h-6 w-6 text-accent" /><p><T>Merci ! L'équipe est prévenue et revient vers vous rapidement si vous avez laissé un contact.</T></p></div>
          ) : (
            <form onSubmit={send} className="space-y-3">
              <div><Label htmlFor="v-t"><T>Titre</T></Label><Input id="v-t" required minLength={5} maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Ex. : on peut voir la commande d'un autre client" /></div>
              <div><Label htmlFor="v-d"><T>Détails</T></Label><Textarea id="v-d" required minLength={20} maxLength={8000} rows={8} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} placeholder="Page concernée, étapes pour reproduire, ce que vous avez pu voir ou faire." /></div>
              <div><Label htmlFor="v-c"><T>Contact (facultatif)</T></Label><Input id="v-c" maxLength={200} value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} placeholder="E-mail ou pseudo pour vous remercier" /></div>
              <Button type="submit" disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}<T>Envoyer</T></Button>
            </form>
          )}
        </CardContent></Card>
        <Card><CardContent className="space-y-2 p-5 text-sm text-muted-foreground">
          <p className="flex items-center gap-2 font-medium text-foreground"><ShieldAlert className="h-4 w-4" /><T>Nos engagements</T></p>
          <ul className="list-disc space-y-1 pl-5">
            <li><T>Réponse sous 72 h ouvrées.</T></li>
            <li><T>Aucune poursuite pour une recherche faite de bonne foi.</T></li>
            <li><T>N'accédez pas aux données des autres utilisateurs au-delà du strict nécessaire, ne modifiez rien et n'interrompez pas le service.</T></li>
            <li><T>Ne publiez rien avant la correction.</T></li>
          </ul>
        </CardContent></Card>
      </div>
    </PageShell>
  );
}
