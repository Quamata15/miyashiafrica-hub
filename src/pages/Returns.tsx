// Lot 16 · retours produits : le client demande, le vendeur accepte ou refuse, puis confirme la réception.
// Le remboursement se fait dans l'app (portefeuille), jamais en espèces.
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { compressImage } from "@/lib/upload";
import PageShell, { EmptyState } from "@/components/layout/PageShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ImagePlus, Loader2, PackageX, X } from "lucide-react";
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";
import { T, useT } from "@/lib/i18n";
import { useSync } from "@/lib/sync";

type Ret = Tables<"return_requests"> & { order?: { product?: { title: string | null } | null } | null };

export const RETURN_REASONS: Record<string, string> = {
  defective: "Article abîmé ou défectueux",
  not_as_described: "Différent de l'annonce",
  wrong_item: "Mauvais article reçu",
  changed_mind: "Il ne me plaît plus",
  other: "Autre raison",
};
const STATUS: Record<string, { label: string; tone: "default" | "secondary" | "outline" | "destructive" }> = {
  requested: { label: "En attente du vendeur", tone: "outline" },
  accepted: { label: "Accepté : renvoyez l'article", tone: "default" },
  rejected: { label: "Refusé", tone: "destructive" },
  received: { label: "Article reçu", tone: "default" },
  refunded: { label: "Remboursé", tone: "default" },
  escalated: { label: "Transmis au support", tone: "secondary" },
  cancelled: { label: "Annulé", tone: "secondary" },
};

function RequestForm({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const [reason, setReason] = useState("defective");
  const [details, setDetails] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  useEffect(() => {
    supabase.from("orders").select("id, total_price, buyer_fee, product:products(title)").eq("id", orderId).maybeSingle()
      .then(({ data }) => setTitle(data ? `${(data as { product?: { title?: string } }).product?.title ?? "Commande"} · ${fcfa(Number(data.total_price) + Number(data.buyer_fee ?? 0))}` : null));
  }, [orderId]);

  const addPhoto = async (file?: File) => {
    if (!user || !file || photos.length >= 4) return;
    setUp(true);
    try {
      const f = await compressImage(file, 1400, 0.82);
      const path = `${user.id}/retour-${Date.now()}.${f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg"}`;
      const { error } = await supabase.storage.from("review-photos").upload(path, f, { contentType: f.type });
      if (error) throw error;
      setPhotos((p) => [...p, supabase.storage.from("review-photos").getPublicUrl(path).data.publicUrl]);
    } catch (e) { toast.error(errMsg(e)); } finally { setUp(false); }
  };

  const send = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("request_return", { p_order: orderId, p_reason: reason, p_details: details || undefined, p_photos: photos });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    toast.success("Demande envoyée au vendeur. Il a 48 h pour répondre.");
    onDone();
  };

  return (
    <Card className="mb-4 border-primary/40"><CardContent className="space-y-3 p-4">
      <h2 className="font-semibold"><T>{"Demander un retour"}</T></h2>
      {title && <p className="text-sm text-muted-foreground"><T>{title}</T></p>}
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={trUi("Raison du retour")}>
        {Object.entries(RETURN_REASONS).map(([k, v]) => (
          <button key={k} type="button" role="radio" aria-checked={reason === k} onClick={() => setReason(k)}
            className={`rounded-lg border px-3 py-2 text-left text-sm ${reason === k ? "border-primary bg-primary/10" : "hover:border-primary/40"}`}>{v}</button>
        ))}
      </div>
      <Textarea rows={3} maxLength={1000} placeholder={trUi("Décrivez le problème (facultatif)")} value={details} onChange={(e) => setDetails(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        {photos.map((u, i) => (
          <div key={u} className="relative h-16 w-16 overflow-hidden rounded-lg border">
            <img src={u} alt="" className="h-full w-full object-cover" />
            <button type="button" aria-label={trUi("Retirer la photo")} onClick={() => setPhotos(photos.filter((_, j) => j !== i))} className="absolute right-0.5 top-0.5 rounded-full bg-background/80 p-0.5"><X className="h-3 w-3" /></button>
          </div>
        ))}
        {photos.length < 4 && (
          <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">
            {up ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}<T>{"Photo"}</T><input type="file" accept="image/*" className="sr-only" onChange={(e) => addPhoto(e.target.files?.[0])} />
          </label>
        )}
      </div>
      <p className="text-xs text-muted-foreground"><T>{"Une fois le retour accepté, renvoyez l'article par un colis MIYASHI ou déposez-le à la boutique. Vous êtes remboursé dans votre portefeuille dès que le vendeur confirme la réception : prix de l'article et frais de service."}</T></p>
      <Button onClick={send} disabled={busy}>{busy ? trUi("Envoi…") : trUi("Envoyer la demande")}</Button>
    </CardContent></Card>
  );
}

export default function Returns() {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const orderId = params.get("order");
  const [rows, setRows] = useState<Ret[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(() => {
    if (!user) return;
    supabase.from("return_requests").select("*, order:orders(product:products(title))").or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`)
      .order("created_at", { ascending: false }).limit(100).then(({ data }) => setRows((data as Ret[]) ?? []));
  }, [user]);
  useSync(() => load());
  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => PromiseLike<{ error: unknown }>, ok: string) => {
    const { error } = await fn();
    if (error) return toast.error(errMsg(error));
    toast.success(ok); load();
  };
  const confirmReceived = async (r: Ret) => {
    const { data, error } = await supabase.rpc("confirm_return_received", { p_id: r.id });
    if (error) return toast.error(errMsg(error));
    const d = data as { refunded?: boolean; escalated?: boolean };
    if (d.escalated) toast.warning("Votre solde ne suffit pas à rembourser : le support prend le relais.");
    else toast.success("Client remboursé, stock remis à jour.");
    load();
  };

  const mine = (rows ?? []).filter((r) => r.buyer_id === user?.id);
  const toHandle = (rows ?? []).filter((r) => r.seller_id === user?.id);
  const Row = ({ r, seller }: { r: Ret; seller: boolean }) => {
  const { t: trUi } = useT();
    const st = STATUS[r.status] ?? { label: r.status, tone: "secondary" as const };
    return (
      <Card><CardContent className="space-y-2 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-medium">{r.order?.product?.title ?? `Commande #${r.order_id.slice(0, 8)}`}</p>
            <p className="text-sm text-muted-foreground">{RETURN_REASONS[r.reason] ?? r.reason} · {fcfa(Number(r.amount))} · {new Date(r.created_at).toLocaleDateString("fr-FR")}</p>
          </div>
          <Badge variant={st.tone}><T>{st.label}</T></Badge>
        </div>
        {r.details && <p className="text-sm">{r.details}</p>}
        {!!r.photos?.length && <div className="flex gap-2">{r.photos.map((u) => <a key={u} href={u} target="_blank" rel="noopener noreferrer"><img src={u} alt={trUi("Photo du retour")} loading="lazy" className="h-14 w-14 rounded object-cover border" /></a>)}</div>}
        {r.seller_note && <p className="text-sm text-muted-foreground"><T>{"Vendeur :"}</T>{" "}{r.seller_note}</p>}
        {seller && r.status === "requested" && (
          <div className="space-y-2">
            <Textarea rows={2} placeholder={trUi("Message au client (obligatoire en cas de refus)")} value={notes[r.id] ?? ""} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => act(() => supabase.rpc("seller_decide_return", { p_id: r.id, p_accept: true, p_note: notes[r.id] || undefined }), "Retour accepté. Le client va renvoyer l'article.")}><T>{"Accepter le retour"}</T></Button>
              <Button size="sm" variant="outline" onClick={() => act(() => supabase.rpc("seller_decide_return", { p_id: r.id, p_accept: false, p_note: notes[r.id] || "" }), "Retour refusé.")}><T>{"Refuser"}</T></Button>
            </div>
          </div>
        )}
        {seller && r.status === "accepted" && (
          <Button size="sm" onClick={() => confirmReceived(r)}><T>{"J'ai reçu l'article : rembourser le client"}</T></Button>
        )}
        {!seller && ["requested", "accepted"].includes(r.status) && (
          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => act(() => supabase.rpc("cancel_return", { p_id: r.id }), "Retour annulé.")}><T>{"Annuler ma demande"}</T></Button>
        )}
        {!seller && r.status === "rejected" && <Link to={`/disputes?order=${r.order_id}`} className="text-sm text-primary underline"><T>{"Pas d'accord ? Ouvrir un litige"}</T></Link>}
      </CardContent></Card>
    );
  };

  return (
    <PageShell title={trUi("Retours")} description="Renvoyer un article et être remboursé dans l'app, ou traiter les retours de vos clients.">
      {orderId && <RequestForm orderId={orderId} onDone={() => { setParams({}); load(); }} />}
      <Tabs defaultValue={toHandle.length && !mine.length ? "seller" : "buyer"}>
        <TabsList><TabsTrigger value="buyer"><T>{"Mes retours ("}</T>{mine.length})</TabsTrigger><TabsTrigger value="seller"><T>{"À traiter ("}</T>{toHandle.filter((r) => ["requested", "accepted"].includes(r.status)).length})</TabsTrigger></TabsList>
        <TabsContent value="buyer" className="mt-3 space-y-3">
          {rows && !mine.length && <EmptyState icon={<PackageX className="h-6 w-6" />} title={trUi("Aucun retour")}><T>{"Depuis vos commandes livrées, choisissez « Demander un retour »."}</T>{" "}<Link to="/dashboard" className="text-primary underline"><T>{"Mes commandes"}</T></Link></EmptyState>}
          {mine.map((r) => <Row key={r.id} r={r} seller={false} />)}
        </TabsContent>
        <TabsContent value="seller" className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground"><T>{"Répondez sous 48 h. Après réception de l'article, le client est remboursé depuis votre portefeuille du montant que la vente vous a rapporté ; MIYASHI rend sa commission."}</T></p>
          {rows && !toHandle.length && <p className="text-sm text-muted-foreground"><T>{"Aucune demande de retour."}</T></p>}
          {toHandle.map((r) => <Row key={r.id} r={r} seller />)}
        </TabsContent>
      </Tabs>
    </PageShell>
  );
}
