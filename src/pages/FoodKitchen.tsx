// Full-screen kitchen and counter screen (tablet or old phone on the wall): big cards, ring on new orders, screen kept awake.
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Maximize } from "lucide-react";
import { errMsg } from "@/lib/ai";
import { frpc } from "@/lib/food";
import KitchenBoard from "@/components/food/KitchenBoard";
import { Button } from "@/components/ui/button";
import { T, useT } from "@/lib/i18n";

type WakeLock = { release: () => Promise<void> };

export default function FoodKitchen() {
  const { t: trUi } = useT();
  const [params, setParams] = useSearchParams();
  const [place, setPlace] = useState<{ id: string; name: string } | null>(null);
  const [places, setPlaces] = useState<{ id: string; name: string }[]>([]);
  const [clock, setClock] = useState(new Date());
  const want = params.get("place");

  useEffect(() => {
    frpc<{ place: { id: string; name: string } | null; places: { id: string; name: string }[] | null }>("food_manager_space", { p_place: want })
      .then((r) => { setPlace(r.place); setPlaces(r.places ?? []); }).catch((e) => toast.error(errMsg(e)));
  }, [want]);
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 30000); return () => clearInterval(t); }, []);
  // keep the screen on while the kitchen screen is open
  useEffect(() => {
    let lock: WakeLock | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLock> } };
    const ask = () => nav.wakeLock?.request("screen").then((l) => { lock = l; }).catch(() => undefined);
    ask();
    const vis = () => { if (document.visibilityState === "visible") ask(); };
    document.addEventListener("visibilitychange", vis);
    return () => { document.removeEventListener("visibilitychange", vis); lock?.release().catch(() => undefined); };
  }, []);

  return (
    <div className="min-h-screen bg-background p-3">
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" asChild><Link to="/restaurants/gestion?onglet=commandes"><ArrowLeft className="mr-1 h-4 w-4" /><T>{"Retour"}</T></Link></Button>
        <h1 className="font-display text-xl font-bold">{place?.name ?? trUi("Cuisine")}</h1>
        {places.length > 1 && <select aria-label={trUi("Établissement")} className="h-9 rounded-md border bg-background px-2 text-sm" value={place?.id ?? ""} onChange={(e) => setParams(new URLSearchParams({ place: e.target.value }), { replace: true })}>
          {places.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
        <span className="ml-auto font-mono text-2xl">{clock.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
        <Button size="sm" variant="outline" onClick={() => document.documentElement.requestFullscreen?.().catch(() => undefined)}><Maximize className="mr-1 h-4 w-4" /><T>{"Plein écran"}</T></Button>
      </header>
      {place ? <KitchenBoard placeId={place.id} big /> : <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}
    </div>
  );
}
