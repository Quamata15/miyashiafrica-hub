// /livreur/<code>: opened by scanning a driver's badge. Anyone sees whether the driver is a verified MIYASHI driver.
// The seller or sender waiting for this driver hands the parcel over from here (countdown starts).
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import type { DriverInfo } from "@/lib/delivery";
import SEOHead from "@/components/SEOHead";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { AlertTriangle, BadgeCheck, CheckCircle2, Handshake, Loader2, ShieldAlert, ShieldCheck, UserRound } from "lucide-react";

type V = DriverInfo & { found: boolean; code?: string; handovers?: { delivery_id: string; ref: string; kind: string; title: string | null; delivery_address: string | null }[] };

export default function DriverCheck() {
  const { code = "" } = useParams();
  const { user, loading } = useAuth();
  const [v, setV] = useState<V | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, string>>({});
  const load = useCallback(() => supabase.rpc("verify_agent", { p_code: code }).then(({ data }) => setV((data as unknown as V) ?? { found: false } as V)), [code]);
  useEffect(() => { if (!loading) load(); }, [loading, user?.id, load]);

  const handover = async (id: string) => {
    setBusy(id);
    const { data, error } = await supabase.rpc("handover_to_driver", { p_delivery_id: id, p_agent_code: v?.code ?? code });
    setBusy(null);
    if (error) return toast.error(errMsg(error));
    const r = data as { success: boolean; error?: string; due_at?: string };
    if (!r.success) return toast.error(r.error ?? "Remise refusée");
    setDone((p) => ({ ...p, [id]: r.due_at ?? "" }));
    toast.success("Colis remis : le livreur a reçu le QR, le compte à rebours est lancé");
  };

  const shell = (body: React.ReactNode) => (
    <div className="min-h-screen bg-muted/40 px-4 py-8">
      <SEOHead title="Vérifier un livreur — MIYASHI" description="Vérification du badge d'un livreur MIYASHI" noindex />
      <div className="mx-auto max-w-md space-y-4"><Link to="/" className="block text-center font-display text-xl font-bold">MIYASHI</Link>{body}</div>
    </div>
  );
  if (!v) return shell(<Card><CardContent className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></CardContent></Card>);
  if (!v.found) return shell(<Card className="border-destructive/40"><CardContent className="space-y-2 p-6 text-center">
    <ShieldAlert className="mx-auto h-10 w-10 text-destructive" /><p className="text-lg font-bold">Badge inconnu</p>
    <p className="text-sm text-muted-foreground">Ce code ne correspond à aucun livreur MIYASHI. Ne remettez pas de colis.</p></CardContent></Card>);

  const ok = v.compliant && v.verified && v.active !== false;
  return shell(<>
    <Card className={ok ? "border-emerald-500/40" : "border-amber-500/40"}><CardContent className="space-y-3 p-6 text-center">
      {v.photo_url ? <img loading="lazy" decoding="async" src={v.photo_url} alt={`Photo de ${v.first_name}`} className="mx-auto h-32 w-32 rounded-full border-4 border-emerald-600 object-cover" />
        : <span className="mx-auto flex h-32 w-32 items-center justify-center rounded-full bg-muted"><UserRound className="h-14 w-14 text-muted-foreground" /></span>}
      <p className="text-2xl font-bold">{v.first_name}</p>
      <p className="text-sm text-muted-foreground">Livreur MIYASHI · <span className="font-mono">{v.code}</span></p>
      {ok ? (
        <div className="flex flex-wrap justify-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-3 py-1 text-sm font-semibold text-emerald-700 dark:text-emerald-300"><ShieldCheck className="h-4 w-4" />Conforme aux normes</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-3 py-1 text-sm font-semibold text-sky-700 dark:text-sky-300"><BadgeCheck className="h-4 w-4" />Vérifié</span>
        </div>
      ) : <p className="flex items-center justify-center gap-1.5 text-sm font-medium text-amber-700 dark:text-amber-300"><AlertTriangle className="h-4 w-4" />Vérification pas encore terminée</p>}
      <p className="text-xs text-muted-foreground">Comparez la photo avec la personne en face de vous.</p>
    </CardContent></Card>

    {(v.handovers ?? []).map((h) => (
      <Card key={h.delivery_id}><CardContent className="space-y-3 p-4">
        <p className="text-sm"><b>{h.kind === "parcel" ? "Colis" : "Commande"} {h.ref}</b>{h.title ? ` · ${h.title}` : ""}</p>
        {done[h.delivery_id] !== undefined ? (
          <p className="flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-5 w-5" />Remis{done[h.delivery_id] ? ` · livraison avant ${new Date(done[h.delivery_id]).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : ""}</p>
        ) : (
          <Button className="h-12 w-full" disabled={!!busy || !v.photo_url} onClick={() => handover(h.delivery_id)}>
            {busy === h.delivery_id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Handshake className="mr-2 h-5 w-5" />}Remettre ce colis à {v.first_name}
          </Button>
        )}
      </CardContent></Card>
    ))}
    {!user && <p className="text-center text-sm text-muted-foreground">Vous êtes le vendeur ou l'expéditeur ? <Link className="text-primary underline" to={`/auth?next=${encodeURIComponent(`/livreur/${code}`)}`}>Connectez-vous</Link> pour lui remettre le colis.</p>}
  </>);
}
