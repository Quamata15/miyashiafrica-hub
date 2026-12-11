import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useShareDriverPosition } from "@/hooks/useShareDriverPosition";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Truck, MapPin, Star, DollarSign, Package, Clock,
  CheckCircle, Award, Navigation, Wifi
} from "lucide-react";
import { toast } from "sonner";
import QuickStatsGrid from "./QuickStatsGrid";
import DriverQRScanner from "@/components/shipping/DriverQRScanner";
import DriverContract from "@/components/driver/DriverContract";
import { useDriverBroadcast } from "@/hooks/useDriverLocation";
import { ProofOfDeliveryDialog, RoutePlanner, rememberPaid } from "@/components/driver/DeliveryTools";
import { flushOutbox, outboxList, startOutbox } from "@/lib/outbox";
import ActiveCourse from "@/components/driver/ActiveCourse";
import AgentCard from "@/components/driver/AgentCard";
import DriverPhoto from "@/components/driver/DriverPhoto";
import { useFocusTarget } from "@/lib/focus";

const DriverOverview = () => {
  useFocusTarget("course", "course");
  const { user } = useAuth();
  const navigate = useNavigate();
  const [driverProfile, setDriverProfile] = useState<any>(null);
  const [pendingDeliveries, setPendingDeliveries] = useState<any[]>([]);
  const [activeDeliveries, setActiveDeliveries] = useState<any[]>([]);
  const [isAvailable, setIsAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [proofFor, setProofFor] = useState<any | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [queued, setQueued] = useState(0);
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);

  // Offline mode: count what is waiting on the phone and send it when the network comes back.
  useEffect(() => {
    startOutbox();
    const count = () => outboxList().then((l) => setQueued(l.filter((i) => !i.key).length), () => undefined);
    const net = () => setOnline(navigator.onLine);
    count();
    window.addEventListener("miyashi-outbox", count); window.addEventListener("online", net); window.addEventListener("offline", net);
    return () => { window.removeEventListener("miyashi-outbox", count); window.removeEventListener("online", net); window.removeEventListener("offline", net); };
  }, []);

  // Auto-broadcast GPS when driver has active deliveries
  const activeDeliveryId = activeDeliveries.length > 0 ? activeDeliveries[0].id : null;
  const { currentPosition: gpsPosition } = useDriverBroadcast(activeDeliveryId, isAvailable && activeDeliveries.length > 0);
  // The buyer sees the position on their order (saved, so it also works after a reload).
  useShareDriverPosition(activeDeliveries.map((d) => d.id));

  useEffect(() => {
    if (user) {
      fetchData();
      const channel = supabase
        .channel(`driver-live-${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "delivery_requests" }, fetchData)
        .subscribe();
      return () => { supabase.removeChannel(channel); };
    }
  }, [user]);

  const fetchData = async () => {
    if (!user) return;
    const [profileRes, pendingRes, activeRes] = await Promise.all([
      supabase.from("driver_profiles").select("*").eq("user_id", user.id).maybeSingle(),
      supabase.from("delivery_requests").select("*").eq("status", "pending").order("created_at", { ascending: false }),
      supabase.from("delivery_requests").select("*").eq("driver_id", user.id).in("status", ["accepted", "picked_up"]).order("created_at", { ascending: false }),
    ]);
    if (profileRes.data) {
      setDriverProfile(profileRes.data);
      setIsAvailable(profileRes.data.is_available);
    }
    // Courses handed to me (by my team or a seller) come first; those handed to another courier are not shown.
    if (pendingRes.data) setPendingDeliveries(pendingRes.data.filter((d) => !d.driver_id || d.driver_id === user.id)
      .sort((a, b) => Number(b.driver_id === user.id) - Number(a.driver_id === user.id)));
    if (profileRes.data && !profileRes.data.photo_url) {
      supabase.from("profiles").select("avatar_url").eq("user_id", user.id).maybeSingle().then(({ data }) => setAvatarUrl(data?.avatar_url ?? null));
    }
    if (activeRes.data) {
      setActiveDeliveries(activeRes.data);
      // Remember, while online, which courses are already paid in the app (needed to hand over without network).
      const orderIds = activeRes.data.map((d: any) => d.order_id).filter(Boolean);
      if (orderIds.length) {
        supabase.from("orders").select("id, payment_status").in("id", orderIds).then(({ data }) => {
          const paid = new Map((data ?? []).map((o) => [o.id, o.payment_status === "paid"]));
          activeRes.data.forEach((d: any) => d.order_id && rememberPaid(d.id, !!paid.get(d.order_id)));
        });
      }
    }
    setLoading(false);
  };

  const toggleAvailability = async () => {
    if (!user) return;
    const next = !isAvailable;
    setIsAvailable(next);
    await supabase.from("driver_profiles").update({ is_available: next }).eq("user_id", user.id);
  };

  const acceptDelivery = async (id: string) => {
    if (!user) return;
    // Through the database: checks the driver space, availability, photo, and that the course is still free.
    const { error } = await supabase.rpc("accept_delivery", { p_id: id });
    if (error) { toast.error(error.message.replace(/^.*?ERROR:\s*/i, "").replace(/\s*CONTEXT:.*$/s, "")); return; }
    toast.success("Course acceptée : l'itinéraire (retrait puis livraison) s'ouvre dans la course, sans quitter MIYASHI");
    fetchData();
  };

  const declineDelivery = async (id: string) => {
    const { error } = await supabase.rpc("decline_delivery" as any, { p_id: id, p_reason: "Refusée par le livreur" });
    if (error) { toast.error(error.message.replace(/^.*?ERROR:\s*/i, "").replace(/\s*CONTEXT:.*$/s, "")); return; }
    toast.success("Course refusée : l'acheteur va choisir un autre livreur");
    fetchData();
  };

  const settleCash = async () => {
    const { data, error } = await supabase.rpc("settle_driver_cash" as any, {});
    if (error) { toast.error(error.message.replace(/^.*?ERROR:\s*/i, "").replace(/\s*CONTEXT:.*$/s, "")); return; }
    toast.success(`${Number((data as any)?.paid ?? 0).toLocaleString("fr-FR")} FCFA reversés`);
    fetchData();
  };

  // Pick-up: the order goes to "shipped" and the buyer is told (same as scanning the parcel QR).
  const startDelivery = async (id: string) => {
    const { error } = await supabase.rpc("start_delivery", { p_id: id });
    if (error) { toast.error(error.message.replace(/^.*?ERROR:\s*/i, "").replace(/\s*CONTEXT:.*$/s, "")); return; }
    toast.success("Retrait confirmé : compte à rebours lancé, le client est prévenu");
    fetchData();
  };

  if (!driverProfile && !loading) {
    return (
      <Card className="border-0 shadow-card">
        <CardContent className="p-8 text-center">
          <Truck className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
          <p className="text-lg font-medium mb-2">Pas encore livreur ?</p>
          <Button onClick={() => navigate("/driver-registration")} className="bg-primary">S'inscrire</Button>
        </CardContent>
      </Card>
    );
  }

  const badgeColors: Record<string, string> = {
    gold: "bg-primary text-primary-foreground",
    silver: "bg-muted-foreground text-background",
    bronze: "bg-secondary/80 text-secondary-foreground",
  };

  const stats = [
    { label: "Livraisons totales", value: driverProfile?.total_deliveries || 0, icon: Package },
    { label: "Note moyenne", value: driverProfile?.average_rating?.toFixed(1) || "0.0", icon: Star },
    { label: "Points fidélité", value: driverProfile?.loyalty_points || 0, icon: Award },
    { label: "Commissions à reverser", value: `${(driverProfile?.commission_balance || 0).toLocaleString("fr-FR")}F`, icon: DollarSign },
  ];

  return (
    <div className="space-y-4">
      {(!online || queued > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <span className="flex-1">{!online ? "Hors connexion : vos remises et votre position sont gardées dans le téléphone." : ""}
            {queued > 0 ? ` ${queued} remise${queued > 1 ? "s" : ""} en attente d'envoi.` : ""}</span>
          {online && queued > 0 && <Button size="sm" variant="outline" onClick={() => flushOutbox()}>Envoyer maintenant</Button>}
        </div>
      )}
      {/* Driver header with availability toggle */}
      <Card className="border-0 shadow-card">
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`w-3 h-3 rounded-full ${isAvailable ? "bg-accent animate-pulse" : "bg-muted-foreground"}`} />
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{driverProfile?.zone || "Lomé"}</span>
                  <Badge className={badgeColors[driverProfile?.badge] || badgeColors.bronze}>
                    <Award className="w-3 h-3 mr-1" />
                    {driverProfile?.badge?.charAt(0).toUpperCase() + driverProfile?.badge?.slice(1)}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground capitalize">{driverProfile?.vehicle_type}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {gpsPosition && (
                <Badge variant="outline" className="text-xs text-accent border-accent/30">
                  <Wifi className="w-3 h-3 mr-1" /> GPS actif
                </Badge>
              )}
              <span className="text-sm">{isAvailable ? "En ligne" : "Hors ligne"}</span>
              <Switch checked={isAvailable} onCheckedChange={toggleAvailability} />
            </div>
          </div>
        </CardContent>
      </Card>

      <QuickStatsGrid stats={stats} loading={loading} />

      {/* Mandatory photo, then the agent code shown at every pickup */}
      {driverProfile && !driverProfile.photo_url && (
        <DriverPhoto photoUrl={null} avatarUrl={avatarUrl} onSaved={(url) => setDriverProfile({ ...driverProfile, photo_url: url })} />
      )}
      {driverProfile?.agent_code && driverProfile?.photo_url && <AgentCard code={driverProfile.agent_code} />}

      {/* Active deliveries */}
      {activeDeliveries.length > 0 && (
        <Card className="border-0 shadow-card border-l-4 border-l-primary">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <Truck className="w-5 h-5 text-primary" />
              Courses en cours ({activeDeliveries.length})
              <span className="ml-auto"><RoutePlanner deliveries={activeDeliveries} position={gpsPosition ? { lat: gpsPosition.lat, lng: gpsPosition.lng } : null} /></span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {activeDeliveries.map((d) => (
              <div key={d.id} id={`course-${d.id}`}>
                <ActiveCourse d={d} agentCode={driverProfile?.agent_code} onDelivered={() => setProofFor(d)}
                  onSelfPickup={() => { if (window.confirm("Confirmer que vous avez le colis en main ? Le compte à rebours démarre.")) startDelivery(d.id); }} />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Pending deliveries */}
      <Card className="border-0 shadow-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg flex items-center gap-2">
            <Navigation className="w-5 h-5" />
            Livraisons disponibles ({pendingDeliveries.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {pendingDeliveries.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <p className="text-sm">{isAvailable ? "Aucune livraison disponible pour le moment" : "Vous êtes hors ligne : passez en « Disponible » pour voir et accepter les courses."}</p>
            </div>
          ) : (
            <div className="space-y-3">
              {pendingDeliveries.slice(0, 8).map((d) => (
                <div key={d.id} id={`course-${d.id}`} className="flex items-center justify-between gap-3 p-3 bg-muted/20 rounded-xl hover:bg-muted/40 transition-colors">
                  <div>
                    <div className="flex items-center gap-2 text-sm">
                      {d.parcel_id ? <Badge className="text-xs">📦 Colis</Badge> : <MapPin className="w-3 h-3 text-secondary" />}
                      <span>{d.pickup_address || "Retrait"} → {d.delivery_address || "Livraison"}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground mt-1">
                      <span>{d.distance_km} km</span>
                      <span className="font-semibold text-foreground">{d.total_delivery_price?.toLocaleString("fr-FR")}F</span>
                      {d.night_surcharge && <Badge variant="outline" className="text-xs">Nuit</Badge>}
                      {Number(d.pickup_cash) > 0 && <Badge className="text-xs bg-amber-500/15 text-amber-600 dark:text-amber-300 border-0">Ancien envoi en espèces : {Number(d.pickup_cash).toLocaleString("fr-FR")}F</Badge>}
                      {Number(d.cash_to_collect) > 0
                        ? <Badge className="text-xs bg-amber-500/15 text-amber-600 dark:text-amber-300 border-0">Ancienne commande en espèces : {Number(d.cash_to_collect).toLocaleString("fr-FR")}F</Badge>
                        : Number(d.pickup_cash) > 0 ? null : <Badge variant="outline" className="text-xs">Payée en ligne</Badge>}
                      {d.driver_id === user?.id && <Badge variant="secondary" className="text-xs">Confiée à vous</Badge>}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col sm:flex-row gap-1.5">
                    <Button size="sm" onClick={() => acceptDelivery(d.id)} className="bg-accent text-accent-foreground">
                      Accepter
                    </Button>
                    {d.driver_id === user?.id && <Button size="sm" variant="outline" onClick={() => declineDelivery(d.id)}>Refuser</Button>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {Number(driverProfile?.commission_balance) > 0 && (
        <Card className="border-amber-500/30 bg-amber-500/[0.06]">
          <CardContent className="p-4 flex flex-wrap items-center gap-3">
            <p className="flex-1 min-w-[14rem] text-sm">Espèces encaissées à reverser : <strong>{Number(driverProfile.commission_balance).toLocaleString("fr-FR")} FCFA</strong>. Reliquat des anciennes courses en espèces : les nouvelles courses se paient toutes dans l'app.</p>
            <Button size="sm" onClick={settleCash}>Reverser depuis mon portefeuille</Button>
          </CardContent>
        </Card>
      )}

      {/* Contract & Badge */}
      <DriverContract />

      {/* QR Scanner */}
      <DriverQRScanner />
      {proofFor && <ProofOfDeliveryDialog delivery={proofFor} onClose={() => setProofFor(null)} onDone={() => { setProofFor(null); fetchData(); }} />}
    </div>
  );
};

export default DriverOverview;
