// Send a simple parcel: anyone with an account, no product needed.
// Price from the distance (pickup -> delivery) and the vehicle, paid in the app: now by the sender, or by the recipient at delivery (never cash).
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { PAYERS, VEHICLES } from "@/lib/delivery";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Crosshair, Loader2, MapPin, Package, Send, User } from "lucide-react";

type Quote = { distance_km: number; price: number; minutes: number; night: boolean; exact: boolean; out_of_city?: boolean; per_km?: number };
const SIZES = [
  { value: "enveloppe", label: "Enveloppe" }, { value: "petit", label: "Petit" },
  { value: "moyen", label: "Moyen" }, { value: "grand", label: "Grand" },
];

export default function Ship() {
  const { user, loading } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({
    description: "", size: "petit", fragile: false, declared_value: "",
    pickup_address: "", pickup_instructions: "", recipient_name: "", recipient_phone: "",
    dropoff_address: "", dropoff_instructions: "", vehicle_type: "moto", payer: "wallet",
  });
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    if (!user || f.pickup_address.trim().length < 3 || f.dropoff_address.trim().length < 3) { setQuote(null); return; }
    const t = setTimeout(() => {
      supabase.rpc("quote_parcel", {
        p_pickup_address: f.pickup_address, p_dropoff_address: f.dropoff_address, p_vehicle: f.vehicle_type,
        p_pickup_lat: gps?.lat, p_pickup_lng: gps?.lng,
      }).then(({ data }) => setQuote((data as unknown as Quote) ?? null));
    }, 500);
    return () => clearTimeout(t);
  }, [user, f.pickup_address, f.dropoff_address, f.vehicle_type, gps]);

  const locate = () => {
    if (!navigator.geolocation) return toast.error("La localisation n'est pas disponible sur cet appareil");
    navigator.geolocation.getCurrentPosition(
      (p) => { setGps({ lat: p.coords.latitude, lng: p.coords.longitude }); if (!f.pickup_address) set("pickup_address", "Ma position actuelle"); toast.success("Position de retrait enregistrée"); },
      () => toast.error("Autorisez la localisation pour utiliser votre position"), { enableHighAccuracy: true, timeout: 10000 });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await supabase.rpc("create_parcel", {
      p: { ...f, declared_value: f.declared_value || null, pickup_lat: gps?.lat ?? null, pickup_lng: gps?.lng ?? null },
    });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    const r = data as { parcel_id: string; ref: string };
    toast.success(`Colis ${r.ref} créé : les livreurs disponibles sont prévenus`);
    nav(`/expeditions?nouveau=${r.parcel_id}`);
  };

  if (!loading && !user) {
    return (
      <PageShell title="Expédier un colis" description="Un livreur MIYASHI récupère votre colis et le livre, suivi en direct.">
        <Card><CardContent className="space-y-3 p-6 text-center">
          <Package className="mx-auto h-10 w-10 text-primary" />
          <p>Connectez-vous pour expédier un colis.</p>
          <Button asChild><Link to={`/auth?next=${encodeURIComponent("/expedier")}`}>Se connecter</Link></Button>
        </CardContent></Card>
      </PageShell>
    );
  }

  return (
    <PageShell title="Expédier un colis" description="Documents, clés, repas, achats : un livreur vérifié vient le chercher et le livre, suivi en direct."
      actions={<Button variant="outline" asChild><Link to="/expeditions">Mes expéditions</Link></Button>}>
      <form onSubmit={submit} className="grid gap-4 lg:grid-cols-[1fr_320px] lg:items-start">
        <div className="space-y-4">
          <Card><CardContent className="space-y-3 p-4">
            <p className="flex items-center gap-2 font-semibold"><Package className="h-4 w-4 text-primary" />Le colis</p>
            <div><Label htmlFor="s-desc">Contenu *</Label>
              <Input id="s-desc" required maxLength={200} value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="Ex. dossier administratif, clés, plat cuisiné" /></div>
            <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Taille">
              {SIZES.map((s) => (
                <button key={s.value} type="button" role="radio" aria-checked={f.size === s.value} onClick={() => set("size", s.value)}
                  className={`rounded-lg border p-2 text-sm ${f.size === s.value ? "border-primary bg-primary/5 font-medium" : "border-border"}`}>{s.label}</button>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-4">
              <label className="flex items-center gap-2 text-sm"><Switch checked={f.fragile} onCheckedChange={(v) => set("fragile", v)} />Fragile</label>
              <div className="min-w-[10rem] flex-1"><Label htmlFor="s-val">Valeur déclarée (FCFA)</Label>
                <Input id="s-val" inputMode="numeric" value={f.declared_value} onChange={(e) => set("declared_value", e.target.value.replace(/\D/g, ""))} placeholder="Facultatif" /></div>
            </div>
          </CardContent></Card>

          <Card><CardContent className="space-y-3 p-4">
            <p className="flex items-center gap-2 font-semibold"><Crosshair className="h-4 w-4 text-orange-600" />Retrait</p>
            <div><Label htmlFor="s-pick">Adresse de retrait *</Label>
              <div className="flex gap-2">
                <Input id="s-pick" required maxLength={300} value={f.pickup_address} onChange={(e) => set("pickup_address", e.target.value)} placeholder="Quartier, rue, repère, ville" />
                <Button type="button" variant="outline" onClick={locate} title="Utiliser ma position" aria-label="Utiliser ma position"><Crosshair className="h-4 w-4" /></Button>
              </div>
              {gps && <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">Position GPS enregistrée : le livreur arrivera au bon endroit.</p>}
            </div>
            <div><Label htmlFor="s-pi">Indications pour le livreur</Label>
              <Input id="s-pi" maxLength={300} value={f.pickup_instructions} onChange={(e) => set("pickup_instructions", e.target.value)} placeholder="Ex. portail bleu, 2e étage" /></div>
          </CardContent></Card>

          <Card><CardContent className="space-y-3 p-4">
            <p className="flex items-center gap-2 font-semibold"><MapPin className="h-4 w-4 text-emerald-600" />Livraison</p>
            <div><Label htmlFor="s-drop">Adresse de livraison *</Label>
              <Input id="s-drop" required maxLength={300} value={f.dropoff_address} onChange={(e) => set("dropoff_address", e.target.value)} placeholder="Quartier, rue, repère, ville" /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label htmlFor="s-rn"><User className="mr-1 inline h-3.5 w-3.5" />Nom du destinataire *</Label>
                <Input id="s-rn" required maxLength={120} value={f.recipient_name} onChange={(e) => set("recipient_name", e.target.value)} /></div>
              <div><Label htmlFor="s-rp">Téléphone du destinataire *</Label>
                <Input id="s-rp" required type="tel" inputMode="tel" maxLength={30} value={f.recipient_phone} onChange={(e) => set("recipient_phone", e.target.value)} placeholder="+228 90 00 00 00" /></div>
            </div>
            <p className="text-xs text-muted-foreground">Le téléphone n'est montré qu'au livreur, une fois le colis en main, et effacé 30 jours après la livraison.</p>
            <div><Label htmlFor="s-di">Indications de livraison</Label>
              <Textarea id="s-di" rows={2} maxLength={300} value={f.dropoff_instructions} onChange={(e) => set("dropoff_instructions", e.target.value)} /></div>
          </CardContent></Card>
        </div>

        <div className="space-y-4 lg:sticky lg:top-24">
          <Card><CardContent className="space-y-3 p-4">
            <p className="font-semibold">Véhicule</p>
            <div className="grid grid-cols-2 gap-2">
              {VEHICLES.map((v) => (
                <button key={v.value} type="button" onClick={() => set("vehicle_type", v.value)} aria-pressed={f.vehicle_type === v.value}
                  className={`rounded-lg border p-2 text-left text-sm ${f.vehicle_type === v.value ? "border-primary bg-primary/5" : "border-border"}`}>
                  <span className="block font-medium">{v.label}</span><span className="text-xs text-muted-foreground">{v.hint}</span>
                </button>
              ))}
            </div>
            <p className="pt-1 font-semibold">Paiement de la livraison</p>
            <p className="text-xs text-muted-foreground">Tout se paie dans l'app : ne remettez jamais d'espèces au livreur.</p>
            <div className="space-y-2">
              {PAYERS.map((p) => (
                <label key={p.value} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2 text-sm ${f.payer === p.value ? "border-primary bg-primary/5" : "border-border"}`}>
                  <input type="radio" name="payer" className="mt-1" checked={f.payer === p.value} onChange={() => set("payer", p.value)} />
                  <span><span className="block font-medium">{p.label}</span><span className="text-xs text-muted-foreground">{p.hint}</span></span>
                </label>
              ))}
            </div>
          </CardContent></Card>
          <Card className="border-primary/30"><CardContent className="space-y-2 p-4">
            {quote ? (<>
              <p className="flex items-baseline justify-between"><span className="text-sm text-muted-foreground">Prix de la livraison</span><span className="text-2xl font-bold">{fcfa(quote.price)}</span></p>
              <p className="text-xs text-muted-foreground">{quote.distance_km} km du retrait à la livraison{quote.exact ? "" : " (estimés d'après les adresses)"}{quote.per_km ? ` · ${quote.per_km} F/km` : ""}{quote.out_of_city ? " · hors de la ville" : ""}{quote.night ? " · tarif de nuit" : ""}.
                Livraison en {quote.minutes} min environ après la remise au livreur. Le trajet du livreur jusqu'au retrait n'est pas facturé.</p>
            </>) : <p className="text-sm text-muted-foreground">Saisissez les deux adresses pour voir le prix.</p>}
            <Button type="submit" className="h-12 w-full" disabled={busy || !quote}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Trouver un livreur
            </Button>
          </CardContent></Card>
        </div>
      </form>
    </PageShell>
  );
}
