import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal, Truck, CheckCircle, XCircle, FileText, KeyRound, Banknote, Navigation, ShoppingBag, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { toast } from "sonner";
import ShippingLabel from "@/components/shipping/ShippingLabel";
import ReviewForm from "@/components/reviews/ReviewForm";
import LiveTracking from "@/components/map/LiveTracking";
import { EmptyState } from "@/components/ui/empty-state";
import { useLive } from "@/hooks/useLive";
import { useFocusTarget } from "@/lib/focus";
import { errMsg } from "@/lib/ai";
import { PayInApp } from "@/components/commerce/PayInApp";

interface Order {
  id: string;
  buyer_id: string;
  seller_id: string;
  product_id: string | null;
  service_id: string | null;
  quantity: number;
  total_price: number;
  status: string;
  payment_status: string;
  delivery_status: string;
  payment_mode?: string;
  fulfillment_method?: string;
  variant_label?: string | null;
  created_at: string;
  product?: { title: string };
  service?: { title: string };
}

interface OrdersTableProps {
  limit?: number;
  /** Show the orders of this seller (shop owner) — used by team members. */
  sellerId?: string;
}

const OrdersTable = ({ limit, sellerId }: OrdersTableProps) => {
  const navigate = useNavigate();
  useFocusTarget("commande", "commande");
  const { user } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [handover, setHandover] = useState<Order | null>(null);
  const [codeInput, setCodeInput] = useState("");

  useEffect(() => {
    if (user) {
      fetchOrders();
    }
  }, [user, sellerId]);
  // New orders and status changes appear without reloading the page.
  useLive("orders", user ? (sellerId ? `seller_id=eq.${sellerId}` : `buyer_id=eq.${user.id}`) : null, () => fetchOrders());

  const fetchOrders = async () => {
    if (!user) return;

    let query = supabase
      .from("orders")
      .select(`
        *,
        product:products(title),
        service:services(title)
      `)
      .or(sellerId ? `seller_id.eq.${sellerId}` : `seller_id.eq.${user.id},buyer_id.eq.${user.id}`)
      .order("created_at", { ascending: false });

    if (limit) {
      query = query.limit(limit);
    }

    const { data, error } = await query;

    if (!error && data) {
      setOrders(data as Order[]);
      const { data: c } = await supabase.from("order_codes").select("order_id, code, used_at").eq("buyer_id", user.id);
      setCodes(Object.fromEntries((c ?? []).filter((x) => !x.used_at).map((x) => [x.order_id, x.code])));
    }
    setLoading(false);
  };

  const updateOrderStatus = async (orderId: string, status: string) => {
    const { error } = await supabase
      .from("orders")
      .update({ status })
      .eq("id", orderId);

    if (error) {
      toast.error(errMsg(error) || "Erreur lors de la mise à jour");
    } else {
      toast.success("Statut mis à jour");
      fetchOrders();
    }
  };

  const [labelFor, setLabelFor] = useState<string | null>(null);
  const [trackFor, setTrackFor] = useState<string | null>(null);
  const [reviewFor, setReviewFor] = useState<{ id: string; target: "listing" | "driver" } | null>(null);
  const labelOrder = orders.find((o) => o.id === labelFor) as (Order & { shipping_address?: string | null }) | undefined;

  const rpcAction = async (fn: "start_service" | "complete_service", orderId: string, ok: string) => {
    const { error } = await supabase.rpc(fn, { p_order_id: orderId });
    if (error) return toast.error(errMsg(error));
    toast.success(ok);
    fetchOrders();
  };

  // Opens a course visible to available drivers (the delivery fee is paid in the app, never in cash).
  const callDriver = async (orderId: string) => {
    const { data, error } = await supabase.rpc("request_driver", { p_order_id: orderId, p_driver_id: null as unknown as string }); // vehicle suggested from the items
    if (error) return toast.error(errMsg(error));
    const r = data as { price?: number; vehicle?: string; out_of_city?: boolean } | null;
    toast.success(`Course publiée aux livreurs disponibles${r?.price ? ` (${r.price.toLocaleString("fr-FR")} FCFA de livraison${r.vehicle ? ` en ${r.vehicle}` : ""}${r.out_of_city ? ", hors ville" : ""})` : ""}`);
    fetchOrders();
  };

  const submitHandover = async () => {
    if (!handover) return;
    const { data, error } = await supabase.rpc("confirm_handover", { p_order_id: handover.id, p_code: codeInput.trim() });
    const res = data as { success: boolean; error?: string; attempts_left?: number } | null;
    if (error || !res?.success) {
      toast.error(error?.message ?? `${res?.error ?? "Code incorrect"}${res?.attempts_left != null ? ` (${res.attempts_left} essais restants)` : ""}`);
      return;
    }
    toast.success(handover.payment_mode === "cod" ? "Paiement à la livraison encaissé, commande terminée" : "Remise confirmée");
    setHandover(null); setCodeInput(""); fetchOrders();
  };

  // Buyer confirms reception → server-side escrow release via RPC
  const confirmReception = async (orderId: string) => {
    try {
      const { error } = await supabase.rpc("confirm_order_reception", { p_order_id: orderId });
      if (error) throw error;

      toast.success("Réception confirmée! Les fonds ont été libérés ✅");
      fetchOrders();
    } catch (err) {
      toast.error(errMsg(err) || "Erreur lors de la confirmation");
    }
  };

  const getStatusBadge = (status: string) => {
    const statusConfig: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
      pending: { label: "En attente", variant: "secondary" },
      confirmed: { label: "Confirmé", variant: "default" },
      processing: { label: "En cours", variant: "default" },
      shipped: { label: "Expédié", variant: "default" },
      delivered: { label: "Livré", variant: "default" },
      completed: { label: "Terminé", variant: "default" },
      cancelled: { label: "Annulé", variant: "destructive" },
    };

    const config = statusConfig[status] || { label: status, variant: "outline" as const };
    return <Badge variant={config.variant}>{config.label}</Badge>;
  };

  if (loading) {
    return <div className="text-center py-8 text-muted-foreground">Chargement...</div>;
  }

  if (orders.length === 0) {
    return (
      sellerId
        ? <EmptyState icon={ShoppingBag} title="Pas encore de commande" text="Partagez votre boutique sur WhatsApp et imprimez son affiche QR : c'est le moyen le plus rapide d'obtenir vos premières ventes."
            action={{ label: "Ajouter un produit", to: "/create?type=product" }} secondary={{ label: "Ma boutique", to: "/shop/manage" }} />
        : <EmptyState icon={ShoppingBag} title="Aucune commande pour le moment" text="Vos achats apparaîtront ici, avec leur suivi de livraison. Votre argent reste protégé jusqu'à la réception."
            action={{ label: "Découvrir le marché", to: "/marketplace" }} />
    );
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Commande</TableHead>
            <TableHead>Article</TableHead>
            <TableHead>Quantité</TableHead>
            <TableHead>Total</TableHead>
            <TableHead>Statut</TableHead>
            <TableHead>Date</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((order) => (
            <TableRow key={order.id} id={`commande-${order.id}`}>
              <TableCell className="font-mono text-sm">
                #{order.id.slice(0, 8)}
              </TableCell>
              <TableCell>
                {order.product?.title || order.service?.title || "N/A"}
                {order.variant_label && <span className="block text-xs text-muted-foreground">{order.variant_label}</span>}
                {order.payment_mode === "cod" && <Badge variant="outline" className="mt-1 text-[10px]">À payer à la livraison</Badge>}
                {order.payment_status === "awaiting_payment" && <Badge variant="outline" className="mt-1 text-[10px]">À payer dans l'app à la réception</Badge>}
                {order.buyer_id === user?.id && order.payment_status === "awaiting_payment" && !["completed", "cancelled"].includes(order.status) && <div className="mt-2 max-w-xs"><PayInApp orderId={order.id} compact onPaid={fetchOrders} /></div>}
                {order.buyer_id === user?.id && codes[order.id] && !["completed", "cancelled"].includes(order.status) && (
                  <span className="block text-xs mt-1">Code de remise : <strong className="font-mono tracking-widest text-primary">{codes[order.id]}</strong></span>
                )}
              </TableCell>
              <TableCell>{order.quantity}</TableCell>
              <TableCell className="font-semibold">
                {order.total_price.toLocaleString("fr-FR")} FCFA
              </TableCell>
              <TableCell>{getStatusBadge(order.status)}</TableCell>
              <TableCell>
                {format(new Date(order.created_at), "dd MMM yyyy", { locale: fr })}
              </TableCell>
              <TableCell className="text-right">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {order.payment_status === "paid" && (
                      <DropdownMenuItem asChild>
                        <Link to={`/invoice/${order.id}`}><FileText className="mr-2 h-4 w-4" />Facture PDF</Link>
                      </DropdownMenuItem>
                    )}
                    {order.seller_id === (sellerId ?? user?.id) && !["completed", "cancelled"].includes(order.status) && (
                      <>
                        {order.product_id && (
                          <DropdownMenuItem onClick={() => setHandover(order)}>
                            {order.payment_mode === "cod" ? <Banknote className="mr-2 h-4 w-4" /> : <KeyRound className="mr-2 h-4 w-4" />}
                            {order.payment_mode === "cod" ? "Encaisser (code client)" : "Remise en main propre (code)"}
                          </DropdownMenuItem>
                        )}
                        {order.service_id ? (
                          <>
                            {order.status === "pending" && (
                              <DropdownMenuItem onClick={() => rpcAction("start_service", order.id, "Prestation commencée : le client est prévenu")}>
                                <CheckCircle className="mr-2 h-4 w-4" />Commencer la prestation
                              </DropdownMenuItem>
                            )}
                            {order.status !== "shipped" && (
                              <DropdownMenuItem onClick={() => rpcAction("complete_service", order.id, "Prestation marquée terminée : le client va valider")}>
                                <Truck className="mr-2 h-4 w-4" />Prestation terminée
                              </DropdownMenuItem>
                            )}
                          </>
                        ) : (
                          <>
                            <DropdownMenuItem onClick={() => updateOrderStatus(order.id, "confirmed")}>
                              <CheckCircle className="mr-2 h-4 w-4" />
                              Confirmer
                            </DropdownMenuItem>
                            {order.fulfillment_method === "delivery" && !["completed", "cancelled", "refunded", "shipped"].includes(order.status) && (
                              <DropdownMenuItem onClick={() => callDriver(order.id)}>
                                <Truck className="mr-2 h-4 w-4" />Appeler un livreur
                              </DropdownMenuItem>
                            )}
                            {order.fulfillment_method === "delivery" && !["completed", "cancelled", "refunded", "shipped"].includes(order.status) && (
                              <DropdownMenuItem onClick={() => navigate("/mes-livreurs")}>
                                <Users className="mr-2 h-4 w-4" />Confier à mon livreur
                              </DropdownMenuItem>
                            )}
                            {order.fulfillment_method === "delivery" && ["processing", "shipped"].includes(order.status) && (
                              <DropdownMenuItem onClick={() => setTrackFor(order.id)}>
                                <Navigation className="mr-2 h-4 w-4" />Suivre / remettre au livreur
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem onClick={() => setLabelFor(order.id)}>
                              <FileText className="mr-2 h-4 w-4" />Bordereau d'expédition (QR)
                            </DropdownMenuItem>
                          </>
                        )}
                        <DropdownMenuItem onClick={() => updateOrderStatus(order.id, "cancelled")}>
                          <XCircle className="mr-2 h-4 w-4" />
                          Annuler (client remboursé)
                        </DropdownMenuItem>
                      </>
                    )}
                    {order.buyer_id === user?.id && order.status === "pending" && (
                      <DropdownMenuItem onClick={() => updateOrderStatus(order.id, "cancelled")}>
                        <XCircle className="mr-2 h-4 w-4" />
                        Annuler (remboursé)
                      </DropdownMenuItem>
                    )}
                    {order.buyer_id === user?.id && order.status === "shipped" && (
                      <DropdownMenuItem onClick={() => confirmReception(order.id)}>
                        <CheckCircle className="mr-2 h-4 w-4 text-accent" />
                        {order.service_id ? "Je valide la prestation" : "Confirmer réception"}
                      </DropdownMenuItem>
                    )}
                    {order.buyer_id === user?.id && ["completed", "shipped"].includes(order.status) && (
                      <>
                        <DropdownMenuItem onClick={() => setReviewFor({ id: order.id, target: "listing" })}>
                          <CheckCircle className="mr-2 h-4 w-4" />Donner mon avis
                        </DropdownMenuItem>
                        {order.product_id && order.fulfillment_method === "delivery" && (
                          <DropdownMenuItem onClick={() => setReviewFor({ id: order.id, target: "driver" })}>
                            <Truck className="mr-2 h-4 w-4" />Noter le livreur
                          </DropdownMenuItem>
                        )}
                      </>
                    )}
                    {order.buyer_id === user?.id && order.product_id && ["delivered", "completed"].includes(order.status) && order.payment_status === "paid" && (
                      <DropdownMenuItem asChild>
                        <Link to={`/retours?order=${order.id}`}><ShoppingBag className="mr-2 h-4 w-4" />Demander un retour</Link>
                      </DropdownMenuItem>
                    )}
                    {order.buyer_id === user?.id && (
                      <DropdownMenuItem onClick={() => {
                        window.location.href = `/disputes?order=${order.id}`;
                      }}>
                        <XCircle className="mr-2 h-4 w-4 text-destructive" />
                        Ouvrir un litige
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Dialog open={!!reviewFor} onOpenChange={(o) => !o && setReviewFor(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{reviewFor?.target === "driver" ? "Noter le livreur" : "Donner mon avis"}</DialogTitle><DialogDescription>Avis vérifié, lié à cette commande.</DialogDescription></DialogHeader>
          {reviewFor && <ReviewForm orderId={reviewFor.id} target={reviewFor.target} onSuccess={() => setReviewFor(null)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={!!trackFor} onOpenChange={(o) => !o && setTrackFor(null)}>
        <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
          <DialogHeader><DialogTitle>Livreur de la commande #{trackFor?.slice(0, 8).toUpperCase()}</DialogTitle>
            <DialogDescription>Suivez-le en direct. À son arrivée, vérifiez sa photo et saisissez son code agent : il reçoit le QR du colis et le compte à rebours démarre.</DialogDescription></DialogHeader>
          {trackFor && <LiveTracking orderId={trackFor} canHandover />}
        </DialogContent>
      </Dialog>
      <Dialog open={!!labelFor} onOpenChange={(o) => !o && setLabelFor(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Bordereau d'expédition</DialogTitle><DialogDescription>Collez-le sur le colis : le livreur scanne le QR code au retrait.</DialogDescription></DialogHeader>
          {labelOrder && <ShippingLabel orderId={labelOrder.id} orderRef={labelOrder.id.slice(0, 8)} productTitle={labelOrder.product?.title ?? "Article"} quantity={labelOrder.quantity}
            sellerId={labelOrder.seller_id} buyerId={labelOrder.buyer_id} deliveryAddress={labelOrder.shipping_address ?? undefined} />}
        </DialogContent>
      </Dialog>
      <Dialog open={!!handover} onOpenChange={(o) => !o && setHandover(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{handover?.payment_mode === "cod" ? "Encaisser le paiement à la livraison" : "Confirmer la remise"}</DialogTitle>
            <DialogDescription>Demandez au client son code à 6 chiffres. {handover?.payment_mode === "cod" ? `Encaissez ${(Number(handover?.total_price ?? 0) + Number((handover as { buyer_fee?: number } | null)?.buyer_fee ?? 0)).toLocaleString("fr-FR")} FCFA en espèces (prix + frais de service de l'acheteur) : la commission MIYASHI sera retenue sur votre portefeuille.` : "Le client confirmera ensuite la réception pour libérer le paiement."}</DialogDescription>
          </DialogHeader>
          <Input inputMode="numeric" maxLength={6} value={codeInput} onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, ""))} placeholder="123456" className="text-center text-2xl tracking-[0.5em] font-mono h-14" aria-label="Code de remise" />
          <DialogFooter><Button onClick={submitHandover} disabled={codeInput.length !== 6}>Valider</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default OrdersTable;
