// Delivery vehicle for a purchase: the one suggested from the items (weight, volume, size, quantity)
// is preselected; every vehicle shows its price for this trip.
import { fcfa } from "@/lib/prefs";
import { useTariffs, VEHICLE_EMOJI, type DeliveryQuote } from "@/lib/delivery";
import { Badge } from "@/components/ui/badge";
import { Lightbulb } from "lucide-react";

export default function VehiclePicker({ quote, onPick }: { quote: DeliveryQuote; onPick: (vehicle: string) => void }) {
  const sug = quote.suggestion;
  const tariffs = useTariffs();
  // A vehicle that can't carry the total weight or volume can't be chosen (unless nothing can).
  const tooSmall = (v: string) => {
    const t = tariffs.find((x) => x.vehicle === v);
    return !!(t && sug && sug.fits && (sug.kg > t.max_kg || sug.liters > t.max_liters));
  };
  return (
    <div className="space-y-2 rounded-xl border p-3">
      {sug && (
        <p className="flex items-start gap-2 text-sm">
          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <span>Conseillé : <strong>{sug.label}</strong> <span className="text-muted-foreground">({sug.reason})</span></span>
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Moyen de livraison">
        {quote.options.map((o) => {
          const on = o.vehicle === quote.vehicle;
          const small = tooSmall(o.vehicle);
          return (
            <button key={o.vehicle} type="button" role="radio" aria-checked={on} disabled={small} onClick={() => onPick(o.vehicle)}
              title={small ? "Trop petit pour cet achat" : undefined}
              className={`rounded-lg border p-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${on ? "border-primary bg-primary/10" : "border-border hover:border-primary/50"}`}>
              <span className="flex items-center justify-between gap-1 font-medium">
                <span>{VEHICLE_EMOJI[o.vehicle]} {o.label}</span>
                {sug?.vehicle === o.vehicle && <Badge variant="secondary" className="px-1 text-[10px]">conseillé</Badge>}
              </span>
              <span className="block font-semibold">{fcfa(o.price)}</span>
              <span className="block text-[11px] text-muted-foreground">{small ? "trop petit pour cet achat" : `${o.per_km} F/km`}</span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {quote.distance_km.toLocaleString("fr-FR")} km{quote.precise ? "" : " (estimation par ville)"} · {quote.out_of_city ? "trajet hors de la ville : tarif au km × 2" : "trajet en ville"}{quote.night ? ` · tarif de nuit (+${quote.night_pct ?? 0} %)` : ""}.
        {sug && !sug.fits && " Volume important : la livraison peut demander plusieurs voyages."}
      </p>
    </div>
  );
}
