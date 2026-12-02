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
import { ProofOfDeliveryDialog, RoutePlanner } from "@/components/driver/DeliveryTools";

const DriverOverview = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [driverProfile, setDriverProfile] = useState<any>(null);
  const [pendingDeliveries, setPendingDeliveries] = useState<any[]>([]);
  const [activeDeliveries, setActiveDeliveries] = useState<any[]>([]);
  const [isAvailable, setIsAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [proofFor, setProofFor] = useState<any | null>(null);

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
    if (pendingRes.data) setPendingDeliveries(pendingRes.data);
    if (activeRes.data) setActiveDeliveries(activeRes.data);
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
    // Through the database: checks the driver space, availability, and that the course is still free.
    const { error } = await supabase.rpc("accept_delivery", { p_id: id });
    if (error) { toast.error(error.message.replace(/^.*?ERROR:\s*/i, "").replace(/\s*CONTEXT:.*$/s, "")); return; }
    toast.success("Livraison acceptée !");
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
    toast.success("Colis récupéré : la course est lancée, le client est prévenu");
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
    { label: "Espèces à reverser", value: `${(driverProfile?.commission_balance || 0).toLocaleString()}F`, icon: DollarSign },
  ];

  return (
    <div className="space-y-4">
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

      {/* Active deliveries */}
      {activeDeliveries.length > 0 && (
        <Card className="border-0 shadow-card border-l-4 border-l-primary">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <Truck className="w-5 h-5 text-primary" />
              Livraisons en cours ({activeDeliveries.length})
              <span className="ml-auto"><RoutePlanner deliveries={activeDeliveries} position={gpsPosition ? { lat: gpsPosition.lat, lng: gpsPosition.lng } : null} /></span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {activeDeliveries.map((d) => (
              <div key={d.id} className="flex items-center justify-between p-3 bg-muted/30 rounded-xl">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <MapPin className="w-3 h-3 text-primary" />
                    <span className="text-sm">{d.pickup_address || "Retrait"}</span>
                    <span className="text-muted-foreground">→</span>
                    <span className="text-sm">{d.delivery_address || "Livraison"}</span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span>{d.distance_km} km</span>
                    <span className="font-semibold text-foreground">{d.total_delivery_price?.toLocaleString()}F</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const loc = d.status === "accepted" ? d.pickup_location : d.delivery_location;
                      const addr = d.status === "accepted" ? d.pickup_address : d.delivery_address;
                      if (loc?.lat && loc?.lng) {
                        window.open(`https://www.google.com/maps/dir/?api=1&destination=${loc.lat},${loc.lng}`, "_blank");
                      } else if (addr) {
                        window.open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(addr)}`, "_blank");
                      }
                    }}
                    className="text-xs"
                  >
                    <Navigation className="w-3 h-3 mr-1" /> GPS
                  </Button>
                  {d.status === "accepted" && (
                    <Button size="sm" onClick={() => startDelivery(d.id)} className="bg-primary">
                      <Package className="w-4 h-4 mr-1" /> Récupéré
                    </Button>
                  )}
                  {d.status === "picked_up" && (
                    <Button size="sm" onClick={() => setProofFor(d)} className="bg-accent text-accent-foreground">
                      <CheckCircle className="w-4 h-4 mr-1" /> Livré
                    </Button>
                  )}
                </div>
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
                <div key={d.id} className="flex items-center justify-between gap-3 p-3 bg-muted/20 rounded-xl hover:bg-muted/40 transition-colors">
                  <div>
                    <div className="flex items-center gap-2 text-sm">
                      <MapPin className="w-3 h-3 text-secondary" />
                      <span>{d.pickup_address || "Retrait"} → {d.delivery_address || "Livraison"}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground mt-1">
                      <span>{d.distance_km} km</span>
                      <span className="font-semibold text-foreground">{d.total_delivery_price?.toLocaleString()}F</span>
                      {d.night_surcharge && <Badge variant="outline" className="text-xs">Nuit</Badge>}
                      {Number(d.cash_to_collect) > 0
                        ? <Badge className="text-xs bg-amber-500/15 text-amber-600 dark:text-amber-300 border-0">Paiement à la livraison : {Number(d.cash_to_collect).toLocaleString("fr-FR")}F à encaisser</Badge>
                        : <Badge variant="outline" className="text-xs">Payée en ligne</Badge>}
                      {d.driver_id === user?.id && <Badge variant="secondary" className="text-xs">Demande pour vous</Badge>}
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
            <p className="flex-1 min-w-[14rem] text-sm">Espèces encaissées à reverser : <strong>{Number(driverProfile.commission_balance).toLocaleString("fr-FR")} FCFA</strong>. Au-delà de 150 000 FCFA, vous ne pouvez plus accepter de course en espèces.</p>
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
