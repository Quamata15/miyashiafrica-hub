// Address field with OpenStreetMap suggestions (no key) and a map to place the pin by hand.
import { saver } from "@/lib/net";
import { T } from "@/lib/i18n";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Loader2, MapPin, MapPinned } from "lucide-react";
import { searchPlaces, type LatLng, type Place } from "@/lib/route";

const PinMap = lazy(() => import("./PinMap"));

export default function PlacePicker({ id, value, onChange, point, onPoint, near, placeholder, required, maxLength = 300 }: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  point?: LatLng | null;
  onPoint: (p: LatLng | null) => void;
  near?: LatLng | null;
  placeholder?: string;
  required?: boolean;
  maxLength?: number;
}) {
  const [items, setItems] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [map, setMap] = useState(false);
  const typed = useRef(false);

  useEffect(() => {
    // data saver: suggestions from 4 letters and after a longer pause (the map pin still works)
    if (!typed.current || value.trim().length < (saver() ? 4 : 3)) { setItems([]); return; }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      const r = await searchPlaces(value, near, ctl.signal);
      if (!ctl.signal.aborted) { setItems(r); setOpen(r.length > 0); setLoading(false); }
    }, saver() ? 1200 : 600);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [value, near]);

  const pick = (p: Place) => { typed.current = false; onChange(p.label.slice(0, maxLength)); onPoint({ lat: p.lat, lng: p.lng }); setOpen(false); setItems([]); };

  return (
    <div className="relative">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Input id={id} required={required} maxLength={maxLength} value={value} autoComplete="off" placeholder={placeholder}
            role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
            onChange={(e) => { typed.current = true; onChange(e.target.value); onPoint(null); }}
            onFocus={() => items.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }} />
          {loading && <Loader2 className="absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
        </div>
        <Button type="button" variant="outline" aria-label="Choisir sur la carte" title="Choisir sur la carte" onClick={() => setMap(true)}><MapPinned className="h-4 w-4" /></Button>
      </div>
      {open && (
        <ul id={`${id}-list`} role="listbox" className="absolute z-50 mt-1 w-full overflow-hidden rounded-md border bg-popover text-sm shadow-md">
          {items.map((p, i) => (
            <li key={`${p.lat},${p.lng},${i}`} role="option" aria-selected={false}>
              <button type="button" className="flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-muted" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)}>
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />{p.label}
              </button>
            </li>
          ))}
          <li className="px-3 py-1 text-[10px] text-muted-foreground">© OpenStreetMap</li>
        </ul>
      )}
      {point && <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300"><T>Point placé sur la carte.</T></p>}
      <Dialog open={map} onOpenChange={setMap}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle><T>Placez le point sur la carte</T></DialogTitle></DialogHeader>
          {map && (
            <Suspense fallback={<div className="grid h-72 place-items-center"><Loader2 className="h-5 w-5 animate-spin" /></div>}>
              <PinMap start={point ?? near ?? null} onDone={(p, label) => { onPoint(p); if (label) { typed.current = false; onChange(label.slice(0, maxLength)); } setMap(false); }} />
            </Suspense>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
