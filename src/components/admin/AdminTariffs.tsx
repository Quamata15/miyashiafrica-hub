// Delivery tariff per km and vehicle (MIYASHI share included), what each vehicle carries (used to
// suggest the vehicle for a purchase), the out-of-town multiplier and the night surcharge.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { loadTariffs, tariffPerKm, VEHICLE_EMOJI, type Tariff } from "@/lib/delivery";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

const num = (v: string | undefined) => (!v || v.trim() === "" ? NaN : Number(v.replace(",", ".")));
const asTariff = (r: Record<string, string>): Tariff => ({
  vehicle: r.vehicle, label: r.label, per_km: num(r.per_km), platform_per_km: num(r.platform_per_km),
  max_per_km: num(r.max_per_km) || undefined, max_platform_per_km: num(r.max_platform_per_km) || undefined,
  max_kg: num(r.max_kg), max_liters: num(r.max_liters), max_length_cm: num(r.max_length_cm), sort: num(r.sort),
});

export default function AdminTariffs() {
  const [rows, setRows] = useState<Record<string, Record<string, string>>>({});
  const [list, setList] = useState<Tariff[]>([]);
  const [mult, setMult] = useState("2");
  const [night, setNight] = useState("50");
  const [nightOut, setNightOut] = useState("85");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const t = await loadTariffs(true);
    setList(t);
    setRows(Object.fromEntries(t.map((x) => [x.vehicle, Object.fromEntries(Object.entries(x).map(([k, v]) => [k, String(v)]))])));
    const { data } = await supabase.from("platform_settings").select("key, value").in("key", ["delivery_out_of_city_multiplier", "delivery_night_surcharge_pct", "delivery_night_surcharge_out_pct"]);
    const setters: Record<string, (v: string) => void> = { delivery_out_of_city_multiplier: setMult, delivery_night_surcharge_pct: setNight, delivery_night_surcharge_out_pct: setNightOut };
    for (const r of data ?? []) setters[r.key]?.(String(r.value));
  };
  useEffect(() => { load(); }, []);

  const set = (v: string, k: string, val: string) => setRows((r) => ({ ...r, [v]: { ...r[v], [k]: val } }));

  const save = async () => {
    const m = num(mult), n = num(night), no = num(nightOut);
    if (!(m >= 1 && m <= 10)) return toast.error("Multiplicateur hors ville : entre 1 et 10");
    if (!(n >= 0 && n <= 300) || !(no >= 0 && no <= 300)) return toast.error("Majoration de nuit : entre 0 et 300 %");
    setBusy(true);
    try {
      for (const t of list) {
        const r = rows[t.vehicle];
        const patch = { per_km: num(r.per_km), platform_per_km: num(r.platform_per_km), max_per_km: num(r.max_per_km), max_platform_per_km: num(r.max_platform_per_km), max_kg: num(r.max_kg), max_liters: num(r.max_liters), max_length_cm: num(r.max_length_cm), updated_at: new Date().toISOString() };
        if (Object.values(patch).some((x) => typeof x === "number" && !(x >= 0))) throw new Error(`${t.label} : valeurs invalides`);
        if (patch.platform_per_km >= patch.per_km) throw new Error(`${t.label} : la part MIYASHI doit être inférieure au prix au km`);
        if (patch.max_per_km < patch.per_km) throw new Error(`${t.label} : le plafond au km doit être au moins égal au prix au km`);
        if (patch.max_platform_per_km < patch.platform_per_km || patch.max_platform_per_km >= patch.max_per_km) throw new Error(`${t.label} : la part MIYASHI au plafond doit être entre la part normale et le plafond`);
        const { error } = await supabase.from("delivery_tariffs").update(patch).eq("vehicle", t.vehicle);
        if (error) throw error;
      }
      for (const [key, value] of [["delivery_out_of_city_multiplier", m], ["delivery_night_surcharge_pct", n], ["delivery_night_surcharge_out_pct", no]] as const) {
        const { error } = await supabase.from("platform_settings").update({ value, updated_at: new Date().toISOString() }).eq("key", key);
        if (error) throw error;
      }
      toast.success("Tarifs enregistrés : ils s'appliquent aux prochaines courses");
      load();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  const moto = rows.moto;
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-lg">Tarif au kilomètre</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Prix payé par le client pour un trajet en ville, de jour, part MIYASHI comprise ; le livreur reçoit le reste. Avec les majorations (hors ville, nuit),
            le prix au km ne dépasse jamais le plafond ; la part MIYASHI monte en proportion jusqu'à sa valeur au plafond.
            {moto && <> Exemple : 10 km à moto en ville = <strong className="text-foreground">{fcfa(num(moto.per_km) * 10)}</strong>, dont {fcfa(num(moto.platform_per_km) * 10)} pour MIYASHI ; hors de la ville = {fcfa(Math.round(tariffPerKm(asTariff(moto), num(mult) || 1).rate * 10))}.</>}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead><tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 pr-2">Véhicule</th><th className="px-2">Prix / km (F)</th><th className="px-2">dont MIYASHI (F)</th><th className="px-2">Livreur (F/km)</th><th className="px-2">Plafond / km (F)</th><th className="px-2">dont MIYASHI au plafond (F)</th>
                <th className="px-2">Charge max (kg)</th><th className="px-2">Volume max (L)</th><th className="px-2">Longueur max (cm)</th>
              </tr></thead>
              <tbody>
                {list.map((t) => {
                  const r = rows[t.vehicle] ?? {};
                  const cell = (k: string, label: string) => (
                    <td className="px-2 py-1.5"><Input type="number" min={0} className="h-9 w-24" value={r[k] ?? ""} onChange={(e) => set(t.vehicle, k, e.target.value)} aria-label={`${t.label} : ${label}`} /></td>
                  );
                  return (
                    <tr key={t.vehicle} className="border-b last:border-0">
                      <td className="py-1.5 pr-2 font-medium">{VEHICLE_EMOJI[t.vehicle]} {t.label}</td>
                      {cell("per_km", "prix au km")}{cell("platform_per_km", "part MIYASHI")}
                      <td className="px-2 text-muted-foreground">{Math.max(0, num(r.per_km) - num(r.platform_per_km)) || "—"}</td>
                      {cell("max_per_km", "plafond au km")}{cell("max_platform_per_km", "part MIYASHI au plafond")}
                      {cell("max_kg", "charge max")}{cell("max_liters", "volume max")}{cell("max_length_cm", "longueur max")}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><Label htmlFor="t-mult">Trajet qui sort de la ville : prix × </Label><Input id="t-mult" type="number" min={1} max={10} step="0.1" value={mult} onChange={(e) => setMult(e.target.value)} /></div>
            <div><Label htmlFor="t-night">Nuit (19 h - 6 h) en ville : + %</Label><Input id="t-night" type="number" min={0} max={300} value={night} onChange={(e) => setNight(e.target.value)} /></div>
            <div><Label htmlFor="t-night-out">Nuit (19 h - 6 h) hors ville : + %</Label><Input id="t-night-out" type="number" min={0} max={300} value={nightOut} onChange={(e) => setNightOut(e.target.value)} /></div>
          </div>
          {moto && (() => {
            const t = asTariff(moto), day = tariffPerKm(t, num(mult) || 1), n = tariffPerKm(t, 1, num(night) || 0), no = tariffPerKm(t, num(mult) || 1, num(nightOut) || 0);
            const f = (x: { rate: number; share: number }) => `${fcfa(Math.round(x.rate * 10))} (MIYASHI ${fcfa(Math.round(x.share * 10))})`;
            return <p className="text-xs text-muted-foreground">10 km à moto : hors ville de jour {f(day)} ; la nuit {f(n)} en ville, {f(no)} hors de la ville.</p>;
          })()}
          <p className="text-xs text-muted-foreground">
            Charge, volume et longueur servent à conseiller le véhicule d'un achat : le moins cher qui transporte tout. Deux lieux sont dans la même ville quand ils
            appartiennent à la même agglomération (Bè, Tokoin, Agoè, Baguida : Lomé).
          </p>
          <Button onClick={save} disabled={busy || !list.length}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Enregistrer les tarifs</Button>
        </CardContent>
      </Card>
    </div>
  );
}
