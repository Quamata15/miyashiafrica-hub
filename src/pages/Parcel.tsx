// Page opened by scanning the QR code on a parcel: /colis/<token>.
// Driver: addresses (pickup recorded). Buyer: "received, checked, all good" or a complaint.
// Seller / sender: live follow-up and hand-over. Anyone else: the status only, no personal data.
// Works for order parcels and for simple parcels (kind = "parcel").
import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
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
import { AlertTriangle, CheckCircle2, Circle, Loader2, MapPin, Navigation, Package, PartyPopper, Phone, ShieldCheck, Truck } from "lucide-react";
import { type Point } from "@/lib/delivery";
import InAppNavigation from "@/components/map/InAppNavigation";
import LiveCourse, { Countdown } from "@/components/delivery/LiveCourse";
import { PayInApp } from "@/components/commerce/PayInApp";
import { useSync } from "@/lib/sync";

type Scan = {
  found: boolean; role?: "guest" | "driver" | "buyer" | "seller" | "sender" | "other"; kind?: "order" | "parcel";
  due_at?: string | null; delivery_id?: string | null; parcel_id?: string; track_token?: string; fragile?: boolean;
  recipient_name?: string | null; recipient_phone?: string | null; pickup_cash?: number | null; pickup?: Point; destination?: Point; ref?: string; shop?: string | null; title?: string | null;
  quantity?: number; status?: string; delivery_status?: string | null; scanned_at?: string | null; delivered_at?: string | null;
  order_id?: string; payment_mode?: string; can_confirm?: boolean; can_dispute?: boolean; dispute_id?: string | null; handover_code?: string | null;
  pickup_address?: string | null; delivery_address?: string | null; pickup_instructions?: string | null; delivery_instructions?: string | null;
  cash_to_collect?: number | null; app_due?: number | null;
};

const REASONS = ["Colis non reçu", "Produit endommagé", "Produit non conforme à la description", "Article manquant ou mauvaise quantité", "Autre problème"];

const step = (s: Scan) => {
  if (s.status === "completed") return 3;
  if (s.delivery_status === "delivered" || s.delivered_at) return 2;
  if (s.delivery_status === "picked_up" || s.scanned_at || s.status === "shipped") return 1;
  return 0;
};
const STEPS = ["Préparée par le vendeur", "En route avec le livreur", "Livrée", "Reçue et validée"];
const PARCEL_STEPS = ["Envoi créé", "En route avec le livreur", "Livré"];

export default function Parcel() {
  const { token = "" } = useParams();
  const { user, loading: authLoading } = useAuth();
  const [s, setS] = useState<Scan | null>(null);
  const [busy, setBusy] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [complain, setComplain] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [done, setDone] = useState<"ok" | "dispute" | null>(null);
  const [sure, setSure] = useState(false); // cash on delivery: second tap to confirm the payment

  const [selfQr, setSelfQr] = useState("");
  useEffect(() => { QRCode.toDataURL(`${window.location.origin}/colis/${token}`, { width: 240, margin: 1 }).then(setSelfQr).catch(() => undefined); }, [token]);
  const load = useCallback(() => supabase.rpc("scan_parcel", { p_token: token }).then(({ data }) => setS((data as Scan) ?? { found: false })), [token]);
  useSync(() => load());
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
    <p className="font-semibold">Colis introuvable</p><p className="text-sm text-muted-foreground">Ce QR code ne correspond à aucun colis MIYASHI.</p></CardContent></Card>);

  const cur = step(s);
  const header = (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-primary/10 p-2"><Package className="h-6 w-6 text-primary" /></span>
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{s.kind === "parcel" ? `Colis ${s.ref}` : `Commande #${s.ref}`}{s.shop ? ` · ${s.shop}` : ""}{s.fragile ? " · ⚠ Fragile" : ""}</p>
            <p className="font-semibold">{s.title ?? "Colis MIYASHI"}{s.quantity && s.quantity > 1 ? ` × ${s.quantity}` : ""}</p>
          </div>
        </div>
        {s.status === "cancelled" ? <p className="font-semibold text-destructive">{s.kind === "parcel" ? "Envoi annulé" : "Commande annulée"}</p> : (
          <ol className="space-y-1.5">
            {(s.kind === "parcel" ? PARCEL_STEPS : STEPS).map((l, i) => (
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
    const cod = s.payment_mode === "cod";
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
      {s.order_id && Number(s.app_due) > 0 && !completed && <Card><CardContent className="p-4"><PayInApp orderId={s.order_id} onPaid={load} /></CardContent></Card>}
      {s.delivery_id && !completed && s.delivery_status !== "delivered" && <Card><CardContent className="p-4"><LiveCourse deliveryId={s.delivery_id} /></CardContent></Card>}
      {s.can_confirm && !complain && (
        <Card><CardContent className="space-y-3 p-5">
          <p className="text-center text-lg font-bold">Vous avez reçu votre commande ?</p>
          {cod ? (
            <p className="text-center text-sm text-muted-foreground">Ouvrez le colis et vérifiez l'article, payez{s.cash_to_collect ? <> <strong className="text-foreground">{fcfa(s.cash_to_collect)}</strong></> : ""} dans l'app (jamais en espèces), puis validez.</p>
          ) : <p className="text-center text-sm text-muted-foreground">Ouvrez le colis et vérifiez l'article avant de valider.</p>}
          {cod && sure ? (
            <div className="space-y-2 rounded-xl border border-emerald-500/40 p-3">
              <p className="text-center text-sm font-medium">Vous confirmez avoir reçu le colis et l'avoir payé dans l'app{s.cash_to_collect ? ` (${fcfa(s.cash_to_collect)})` : ""} ?</p>
              <div className="flex gap-2">
                <Button variant="ghost" className="flex-1" onClick={() => setSure(false)}>Pas encore</Button>
                <Button className="flex-1 bg-emerald-600 hover:bg-emerald-700" onClick={confirm} disabled={busy}>
                  {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}Oui, je confirme
                </Button>
              </div>
            </div>
          ) : (
          <Button className="h-14 w-full bg-emerald-600 text-base hover:bg-emerald-700" onClick={cod ? () => setSure(true) : confirm} disabled={busy}>
            {busy ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <CheckCircle2 className="mr-2 h-5 w-5" />}{cod ? "Reçue, vérifiée et payée dans l'app" : "Reçue, vérifiée, tout est bon"}
          </Button>
          )}
          {cod && s.handover_code && <p className="text-center text-xs text-muted-foreground">Ou donnez ce code au livreur : <span className="font-mono text-base font-bold tracking-[0.3em] text-foreground">{s.handover_code}</span></p>}
          <Button variant="outline" className="h-12 w-full border-amber-500/60 text-amber-700" onClick={() => setComplain(true)}>
            <AlertTriangle className="mr-2 h-4 w-4" />Il y a un problème : faire une réclamation
          </Button>
        </CardContent></Card>
      )}
      {!s.can_confirm && s.payment_mode === "cod" && s.handover_code && (
        <Card><CardContent className="space-y-2 p-5 text-center">
          <p className="font-semibold">Paiement à la livraison</p>
          <p className="text-sm text-muted-foreground">Payez dans l'app (jamais en espèces), vérifiez le colis, puis donnez ce code au livreur :</p>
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
    const picked = s.delivery_status === "picked_up";
    const canRoute = !!(s.destination || s.delivery_address);
    const finished = s.delivery_status === "delivered";
    return shell(<>
      <Card className="border-primary/40"><CardContent className="space-y-3 p-5">
        <p className="flex items-center gap-2 font-semibold text-primary"><Truck className="h-5 w-5" />{finished ? "Colis livré" : "Colis pris en charge"}</p>
        {picked && <Countdown due={s.due_at} big />}
        <div className="flex items-start gap-2"><Package className="mt-0.5 h-4 w-4 shrink-0" /><div><p className="text-xs text-muted-foreground">RETRAIT</p><p className="text-sm font-medium">{s.pickup_address ?? "—"}</p>
          {s.pickup_instructions && <p className="text-xs italic text-muted-foreground">{s.pickup_instructions}</p>}</div></div>
        <div className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0" /><div><p className="text-xs text-muted-foreground">LIVRAISON</p><p className="text-sm font-medium">{s.delivery_address ?? "—"}</p>
          {s.delivery_instructions && <p className="text-xs italic text-muted-foreground">{s.delivery_instructions}</p>}</div></div>
        {s.recipient_name && (
          <p className="flex flex-wrap items-center gap-2 text-sm"><b>{s.recipient_name}</b>
            {s.recipient_phone && <a className="inline-flex items-center gap-1 text-primary underline" href={`tel:${s.recipient_phone}`}><Phone className="h-3.5 w-3.5" />Appeler</a>}</p>
        )}
        {s.pickup_cash != null && !picked && !finished && <p className="rounded-lg bg-amber-500/10 p-2 text-sm font-semibold">À encaisser au retrait : {fcfa(s.pickup_cash)}</p>}
        {s.cash_to_collect != null && !finished && <p className="rounded-lg bg-amber-500/10 p-2 text-sm font-semibold">À encaisser à la livraison : {fcfa(s.cash_to_collect)}</p>}
        {Number(s.app_due) > 0 && !finished && <p className="rounded-lg bg-primary/10 p-2 text-sm font-semibold">Le client doit payer {fcfa(Number(s.app_due))} dans l'app avant la remise. N'acceptez jamais d'espèces : la remise est bloquée tant que ce n'est pas payé.</p>}
        {!finished && <Button className="w-full" onClick={() => setNavOpen(true)} disabled={!canRoute}><Navigation className="mr-2 h-4 w-4" />Itinéraire</Button>}
        <InAppNavigation open={navOpen} onClose={() => setNavOpen(false)} destination={{ point: s.destination, address: s.delivery_address, label: "Livraison" }}
          stop={picked ? null : { point: s.pickup, address: s.pickup_address, label: "Retrait" }} />
        {!finished && selfQr && (
          <div className="rounded-xl border border-foreground/10 p-3 text-center">
            <img loading="lazy" decoding="async" src={selfQr} alt="QR du colis" className="mx-auto h-40 w-40" />
            <p className="text-xs text-muted-foreground">{s.kind === "parcel"
              ? "QR du colis. À la remise, demandez au destinataire son code de 6 chiffres."
              : "QR du colis. À la remise, le client scanne ce QR (sur l'étiquette ou sur votre écran) pour valider, ou vous donne son code."}</p>
          </div>
        )}
        <Button variant="outline" className="w-full" asChild><Link to="/dashboard">Mes livraisons</Link></Button>
      </CardContent></Card>
      {header}
    </>);
  }

  // Seller, guest, anyone else
  return shell(<>
    {header}
    {(s.role === "seller" || s.role === "sender") && (
      <Card><CardContent className="space-y-3 p-4">
        <p className="text-sm text-muted-foreground"><ShieldCheck className="mr-1 inline h-4 w-4 text-primary" />
          {s.role === "seller" ? "Vous êtes le vendeur. Le client validera la réception en scannant ce QR code." : "Vous êtes l'expéditeur. Le destinataire donnera son code au livreur à la remise."}</p>
        {s.delivery_id && <LiveCourse deliveryId={s.delivery_id} canHandover onChange={load} />}
        {s.role === "sender" && <Button variant="outline" className="w-full" asChild><Link to="/expeditions">Mes expéditions</Link></Button>}
      </CardContent></Card>
    )}
    {s.role === "guest" && (
      <Card><CardContent className="space-y-3 p-5 text-center">
        <p className="font-semibold">C'est votre colis ?</p>
        <p className="text-sm text-muted-foreground">Connectez-vous avec le compte qui a passé la commande : le bouton de validation de la réception apparaît ici. Livreur : connectez-vous pour voir les adresses.</p>
        <Button className="w-full" asChild><Link to={`/auth?next=${encodeURIComponent(`/colis/${token}`)}`}>Se connecter</Link></Button>
        <p className="text-xs text-muted-foreground">Commande passée sans compte ? Ouvrez ce QR code avec le téléphone et le navigateur utilisés pour la commande.</p>
      </CardContent></Card>
    )}
    {s.role === "other" && (
      <Card><CardContent className="space-y-3 p-5 text-center">
        <p className="text-sm text-muted-foreground">Vous êtes connecté avec un compte qui n'est ni l'acheteur, ni le vendeur, ni le livreur de ce colis. C'est votre commande ? Connectez-vous avec le compte qui l'a passée pour valider la réception.</p>
        <Button variant="outline" className="w-full" onClick={async () => { await supabase.auth.signOut(); window.location.href = `/auth?next=${encodeURIComponent(`/colis/${token}`)}`; }}>Changer de compte</Button>
      </CardContent></Card>
    )}
  </>);
}
