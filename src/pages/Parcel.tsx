// Page opened by scanning the QR code on a parcel: /colis/<token>.
// Driver: addresses (pickup recorded). Buyer: "received, checked, all good" or a complaint.
// Seller: where the parcel is. Anyone else: the status only, no personal data.
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import SEOHead from "@/components/SEOHead";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Circle, Loader2, MapPin, Package, PartyPopper, ShieldCheck, Truck } from "lucide-react";

type Scan = {
  found: boolean; role?: "guest" | "driver" | "buyer" | "seller" | "other"; ref?: string; shop?: string | null; title?: string | null;
  quantity?: number; status?: string; delivery_status?: string | null; scanned_at?: string | null; delivered_at?: string | null;
  order_id?: string; payment_mode?: string; can_confirm?: boolean; can_dispute?: boolean; dispute_id?: string | null; handover_code?: string | null;
  pickup_address?: string | null; delivery_address?: string | null; pickup_instructions?: string | null; delivery_instructions?: string | null;
  cash_to_collect?: number | null;
};

const REASONS = ["Colis non reçu", "Produit endommagé", "Produit non conforme à la description", "Article manquant ou mauvaise quantité", "Autre problème"];

const step = (s: Scan) => {
  if (s.status === "completed") return 3;
  if (s.delivery_status === "delivered" || s.delivered_at) return 2;
  if (s.delivery_status === "picked_up" || s.scanned_at || s.status === "shipped") return 1;
  return 0;
};
const STEPS = ["Préparée par le vendeur", "En route avec le livreur", "Livrée", "Reçue et validée"];

export default function Parcel() {
  const { token = "" } = useParams();
  const { user, loading: authLoading } = useAuth();
  const [s, setS] = useState<Scan | null>(null);
  const [busy, setBusy] = useState(false);
  const [complain, setComplain] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [done, setDone] = useState<"ok" | "dispute" | null>(null);

  const load = useCallback(() => supabase.rpc("scan_parcel", { p_token: token }).then(({ data }) => setS((data as Scan) ?? { found: false })), [token]);
  useEffect(() => { if (!authLoading) load(); }, [authLoading, user?.id, load]);

  const confirm = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("confirm_parcel", { p_token: token });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    setDone("ok"); load();
  };
  const sendDispute = async () => {
    if (!s?.order_id || !reason) return;
    setBusy(true);
    const { error } = await supabase.rpc("open_dispute", { p_order_id: s.order_id, p_reason: reason, p_description: details || undefined });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    setDone("dispute"); setComplain(false); load();
  };

  const shell = (body: React.ReactNode) => (
    <div className="min-h-screen bg-muted/40 px-4 py-8">
      <SEOHead title="Suivi du colis — MIYASHI" description="Suivi et réception d'un colis MIYASHI" noindex />
      <div className="mx-auto max-w-md space-y-4">
        <Link to="/" className="block text-center font-display text-xl font-bold">MIYASHI</Link>
        {body}
      </div>
    </div>
  );

  if (!s) return shell(<Card><CardContent className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></CardContent></Card>);
  if (!s.found) return shell(<Card><CardContent className="space-y-2 p-6 text-center"><AlertTriangle className="mx-auto h-8 w-8 text-amber-500" />
    <p className="font-semibold">Colis introuvable</p><p className="text-sm text-muted-foreground">Ce QR code ne correspond à aucune commande MIYASHI.</p></CardContent></Card>);

  const cur = step(s);
  const header = (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-primary/10 p-2"><Package className="h-6 w-6 text-primary" /></span>
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Commande #{s.ref}{s.shop ? ` · ${s.shop}` : ""}</p>
            <p className="font-semibold">{s.title ?? "Colis MIYASHI"}{s.quantity && s.quantity > 1 ? ` × ${s.quantity}` : ""}</p>
          </div>
        </div>
        {s.status === "cancelled" ? <p className="font-semibold text-destructive">Commande annulée</p> : (
          <ol className="space-y-1.5">
            {STEPS.map((l, i) => (
              <li key={l} className={`flex items-center gap-2 text-sm ${i <= cur ? "font-medium" : "text-muted-foreground"}`}>
                {i <= cur ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <Circle className="h-4 w-4" />}{l}
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );

  // Buyer
  if (s.role === "buyer") {
    const completed = s.status === "completed";
    return shell(<>
      {done === "ok" || (completed && !s.dispute_id && done !== "dispute") ? (
        <Card className="border-emerald-500/40 bg-emerald-500/5"><CardContent className="space-y-2 p-6 text-center">
          <PartyPopper className="mx-auto h-10 w-10 text-emerald-600" />
          <p className="text-lg font-bold">Commande reçue et validée ✅</p>
          <p className="text-sm text-muted-foreground">Merci ! Le vendeur et le livreur sont prévenus.</p>
        </CardContent></Card>
      ) : null}
      {s.dispute_id || done === "dispute" ? (
        <Card className="border-amber-500/40 bg-amber-500/5"><CardContent className="space-y-2 p-5 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-amber-600" />
          <p className="font-semibold">Réclamation enregistrée</p>
          <p className="text-sm text-muted-foreground">L'équipe MIYASHI examine votre réclamation et vous répond dans la messagerie.</p>
          <Button variant="outline" size="sm" asChild><Link to="/disputes">Suivre ma réclamation</Link></Button>
        </CardContent></Card>
      ) : null}
      {header}
      {s.can_confirm && !complain && (
        <Card><CardContent className="space-y-3 p-5">
          <p className="text-center text-lg font-bold">Vous avez reçu votre commande ?</p>
          <p className="text-center text-sm text-muted-foreground">Ouvrez le colis et vérifiez l'article avant de valider.</p>
          <Button className="h-14 w-full bg-emerald-600 text-base hover:bg-emerald-700" onClick={confirm} disabled={busy}>
            {busy ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <CheckCircle2 className="mr-2 h-5 w-5" />}Reçue, vérifiée, tout est bon
          </Button>
          <Button variant="outline" className="h-12 w-full border-amber-500/60 text-amber-700" onClick={() => setComplain(true)}>
            <AlertTriangle className="mr-2 h-4 w-4" />Il y a un problème : faire une réclamation
          </Button>
        </CardContent></Card>
      )}
      {!s.can_confirm && s.payment_mode === "cod" && s.handover_code && (
        <Card><CardContent className="space-y-2 p-5 text-center">
          <p className="font-semibold">Paiement à la livraison</p>
          <p className="text-sm text-muted-foreground">Vérifiez le colis, payez le livreur, puis donnez-lui ce code :</p>
          <p className="font-mono text-3xl font-bold tracking-[0.4em]">{s.handover_code}</p>
          {s.can_dispute && <Button variant="link" className="text-amber-700" onClick={() => setComplain(true)}>Un problème ? Faire une réclamation</Button>}
        </CardContent></Card>
      )}
      {!s.can_confirm && s.can_dispute && !complain && s.payment_mode !== "cod" && (
        <Button variant="outline" className="w-full border-amber-500/60 text-amber-700" onClick={() => setComplain(true)}><AlertTriangle className="mr-2 h-4 w-4" />Faire une réclamation</Button>
      )}
      {complain && s.can_dispute && (
        <Card><CardContent className="space-y-3 p-5">
          <p className="font-semibold">Quel est le problème ?</p>
          <div className="grid gap-2">
            {REASONS.map((r) => (
              <button key={r} type="button" onClick={() => setReason(r)}
                className={`rounded-lg border p-3 text-left text-sm ${reason === r ? "border-primary bg-primary/5 font-medium" : "border-border"}`}>{r}</button>
            ))}
          </div>
          <div><Label htmlFor="pc-details">Détails (facultatif)</Label>
            <Textarea id="pc-details" rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Décrivez ce qui ne va pas" /></div>
          <p className="text-xs text-muted-foreground">Vous pourrez ajouter des photos dans le suivi de la réclamation.</p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setComplain(false)}>Retour</Button>
            <Button className="flex-1" onClick={sendDispute} disabled={!reason || busy}>{busy ? "Envoi…" : "Envoyer la réclamation"}</Button>
          </div>
        </CardContent></Card>
      )}
    </>);
  }

  // Driver
  if (s.role === "driver") {
    return shell(<>
      <Card className="border-primary/40"><CardContent className="space-y-3 p-5">
        <p className="flex items-center gap-2 font-semibold text-primary"><Truck className="h-5 w-5" />Colis pris en charge</p>
        <div className="flex items-start gap-2"><Package className="mt-0.5 h-4 w-4 shrink-0" /><div><p className="text-xs text-muted-foreground">RETRAIT</p><p className="text-sm font-medium">{s.pickup_address ?? "—"}</p>
          {s.pickup_instructions && <p className="text-xs italic text-muted-foreground">{s.pickup_instructions}</p>}</div></div>
        <div className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0" /><div><p className="text-xs text-muted-foreground">LIVRAISON</p><p className="text-sm font-medium">{s.delivery_address ?? "—"}</p>
          {s.delivery_instructions && <p className="text-xs italic text-muted-foreground">{s.delivery_instructions}</p>}</div></div>
        {s.cash_to_collect != null && <p className="rounded-lg bg-amber-500/10 p-2 text-sm font-semibold">À encaisser : {fcfa(s.cash_to_collect)}</p>}
        <p className="text-xs text-muted-foreground">À la remise, le client scanne ce même QR pour valider, ou vous donne son code de remise.</p>
        <Button className="w-full" asChild><Link to="/dashboard">Mes livraisons</Link></Button>
      </CardContent></Card>
      {header}
    </>);
  }

  // Seller, guest, anyone else
  return shell(<>
    {header}
    {s.role === "seller" && <Card><CardContent className="p-4 text-sm text-muted-foreground"><ShieldCheck className="mr-1 inline h-4 w-4 text-primary" />
      Vous êtes le vendeur. Le client validera la réception en scannant ce QR code.</CardContent></Card>}
    {s.role === "guest" && (
      <Card><CardContent className="space-y-3 p-5 text-center">
        <p className="font-semibold">C'est votre colis ?</p>
        <p className="text-sm text-muted-foreground">Connectez-vous pour confirmer la réception ou signaler un problème. Livreur : connectez-vous pour voir les adresses.</p>
        <Button className="w-full" asChild><Link to={`/auth?next=${encodeURIComponent(`/colis/${token}`)}`}>Se connecter</Link></Button>
      </CardContent></Card>
    )}
    {s.role === "other" && <p className="text-center text-sm text-muted-foreground">Seuls l'acheteur, le vendeur et le livreur de ce colis voient plus de détails.</p>}
  </>);
}
