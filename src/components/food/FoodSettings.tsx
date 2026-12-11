// Restaurant settings: identity and photos, address on the map, opening hours, how people order and pay (always in the app),
// delivery, bookings, catering, stamp card, hygiene certificate, team and printable table QR codes.
import { useState } from "react";
import { toast } from "sonner";
import { BadgeCheck, Camera, Copy, FileCheck2, Loader2, Printer, QrCode, Trash2, UserPlus } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { uploadFile } from "@/lib/upload";
import { CUISINES, DAY_NAMES, frpc, KINDS, MODES, STAFF_ROLES, type Hours, type Mode } from "@/lib/food";
import type { LatLng } from "@/lib/route";
import PlacePicker from "@/components/map/PlacePicker";
import { printPoster } from "@/components/wallet/MerchantQr";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { T, useT } from "@/lib/i18n";

export type PlaceRow = {
  id: string; slug: string; name: string; kind: string; cuisines: string[]; description: string | null; country: string; city: string; district: string | null; address: string;
  landmark: string | null; lat: number | null; lng: number | null; logo_url: string | null; cover_url: string | null; photos: string[]; opening_hours: Hours; modes: Mode[];
  min_order: number; prep_minutes: number; accepts_preorder: boolean; allow_pay_later: boolean; delivery_radius_km: number; vehicle: string; price_level: number;
  halal: boolean; wifi: boolean; parking: boolean; air_conditioned: boolean; terrace: boolean; tables_count: number; takes_reservations: boolean; reservation_deposit: number;
  does_catering: boolean; loyalty_every: number | null; loyalty_value: number; closed_until: string | null; closed_note: string | null; status: string;
  hygiene_status: string; hygiene_note: string | null; owner_id: string;
};
type Staff = { user_id: string; name: string | null; role: string; joined_at: string };

const COUNTRIES = [["TG", "Togo"], ["BJ", "Bénin"], ["CI", "Côte d'Ivoire"], ["SN", "Sénégal"], ["BF", "Burkina Faso"], ["ML", "Mali"], ["NE", "Niger"], ["GH", "Ghana"], ["NG", "Nigeria"], ["CM", "Cameroun"], ["GN", "Guinée"], ["GA", "Gabon"]];

export default function FoodSettings({ place, role, staff, invites, reload }: { place: PlaceRow; role: string; staff: Staff[] | null; invites: { code: string; role: string; expires_at: string }[] | null; reload: () => void }) {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const [f, setF] = useState<PlaceRow>(place);
  const [point, setPoint] = useState<LatLng | null>(place.lat != null ? { lat: place.lat, lng: place.lng! } : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tables, setTables] = useState(String(Math.max(place.tables_count, 1)));
  const set = <K extends keyof PlaceRow>(k: K, v: PlaceRow[K]) => setF((x) => ({ ...x, [k]: v }));
  const owner = role === "owner";

  const save = async (status?: string) => {
    setBusy(status ?? "save");
    try {
      const { id, name, kind, cuisines, description, country, city, district, address, landmark, logo_url, cover_url, photos, opening_hours, modes, min_order, prep_minutes, accepts_preorder,
        allow_pay_later, delivery_radius_km, vehicle, price_level, halal, wifi, parking, air_conditioned, terrace, tables_count, takes_reservations, reservation_deposit, does_catering,
        loyalty_every, loyalty_value, closed_until, closed_note } = f;
      const r = await frpc<{ status: string }>("food_save_place", { p: { id, name, kind, cuisines, description: description ?? "", country, city, district: district ?? "", address, landmark: landmark ?? "",
        lat: point?.lat ?? "", lng: point?.lng ?? "", logo_url, cover_url, photos, opening_hours, modes, min_order, prep_minutes, accepts_preorder, allow_pay_later, delivery_radius_km, vehicle,
        price_level, halal, wifi, parking, air_conditioned, terrace, tables_count, takes_reservations, reservation_deposit, does_catering, loyalty_every: loyalty_every ?? "", loyalty_value,
        closed_until: closed_until ?? "", closed_note: closed_note ?? "", ...(status ? { status } : {}) } });
      toast.success(status === "published" ? trUi("Restaurant en ligne 🎉") : status === "draft" ? trUi("Restaurant retiré du site") : trUi("Enregistré"));
      set("status", r.status); reload();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); }
  };
  const upload = async (file: File | undefined, k: "logo_url" | "cover_url" | "photos") => {
    if (!file || !user) return;
    setBusy(k);
    try { const url = await uploadFile("product-media", user.id, file); if (k === "photos") set("photos", [...f.photos, url].slice(0, 12)); else set(k, url); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); }
  };
  const hygiene = async (file: File | undefined) => {
    if (!file || !user) return;
    setBusy("hyg");
    try { const path = await uploadFile("food-documents", user.id, file, { publicUrl: false }); await frpc("food_submit_hygiene", { p_place: f.id, p_path: path }); toast.success(trUi("Document envoyé : vérification par MIYASHI sous 48 h")); reload(); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); }
  };
  const setDay = (d: number, ranges: [string, string][]) => set("opening_hours", { ...f.opening_hours, [String(d)]: ranges });
  const copyAll = (d: number) => { const r = f.opening_hours[String(d)] ?? []; const h: Hours = {}; for (let i = 0; i < 7; i++) h[String(i)] = r.map((x) => [...x] as [string, string]); set("opening_hours", h); };
  const invite = async (r: string) => {
    try { const code = await frpc<string>("food_invite", { p_place: f.id, p_role: r }); await navigator.clipboard?.writeText(code).catch(() => undefined); toast.success(`${trUi("Code")} ${code} ${trUi("copié : à donner à votre employé (valable 7 jours)")}`); reload(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  const printTables = async () => {
    const n = Math.min(Math.max(Number(tables) || 1, 1), 60);
    const w = window.open("", "_blank", "width=800,height=900");
    if (!w) return;
    const cards = await Promise.all(Array.from({ length: n }).map(async (_, i) => {
      const url = `${window.location.origin}/restaurant/${f.slug}?table=${i + 1}`;
      return `<div class="c"><img src="${await QRCode.toDataURL(url, { margin: 1, width: 260 })}" alt=""><h2>Table ${i + 1}</h2><p>Scannez, commandez, payez dans l'app MIYASHI</p></div>`;
    }));
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
    w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(f.name)} · QR tables</title><style>body{font-family:system-ui,Arial;margin:0}
      .g{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;padding:12px}.c{border:4px solid #e8a317;border-radius:18px;text-align:center;padding:12px;page-break-inside:avoid}
      img{width:220px;height:220px}h2{margin:4px 0;font-size:26px}p{margin:0;font-size:13px}.b{font-weight:800;color:#b8790f}</style></head>
      <body><div class="g">${cards.join("")}</div><script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`);
    w.document.close();
  };
  const printShop = async () => {
    printPoster({ title: f.name, subtitle: trUi("Notre carte et nos plats du jour sur MIYASHI"), qr: await QRCode.toDataURL(`${window.location.origin}/restaurant/${f.slug}`, { margin: 1, width: 600 }),
      footer: trUi("Commandez et payez dans l'app. Jamais d'espèces.") });
  };

  const Toggle = ({ k, label }: { k: "halal" | "wifi" | "parking" | "air_conditioned" | "terrace" | "accepts_preorder" | "allow_pay_later" | "takes_reservations" | "does_catering"; label: string }) =>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f[k]} onChange={(e) => set(k, e.target.checked)} /><T>{label}</T></label>;

  return (
    <div className="space-y-4">
      <div className={`flex flex-wrap items-center gap-2 rounded-2xl border p-3 text-sm ${f.status === "published" ? "border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30" : "border-amber-300 bg-amber-50 dark:bg-amber-950/30"}`}>
        <b><T>{f.status === "published" ? "En ligne" : f.status === "suspended" ? "Suspendu par la modération" : "Brouillon : pas encore visible"}</T></b>
        <span className="text-xs text-muted-foreground"><T>{"Pour publier : 3 plats avec prix, vos horaires, et votre position sur la carte si vous livrez."}</T></span>
        <div className="ml-auto flex gap-2">
          {f.status === "draft" && <Button size="sm" disabled={!!busy} onClick={() => save("published")}>{busy === "published" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}<T>{"Publier"}</T></Button>}
          {f.status === "published" && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => save("draft")}><T>{"Retirer du site"}</T></Button>}
        </div>
      </div>

      <Box title="Identité">
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label htmlFor="fs-name"><T>{"Nom"}</T></Label><Input id="fs-name" value={f.name} maxLength={80} onChange={(e) => set("name", e.target.value)} /></div>
          <div><Label htmlFor="fs-kind"><T>{"Type"}</T></Label>
            <select id="fs-kind" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.kind} onChange={(e) => set("kind", e.target.value)}>{KINDS.map((k) => <option key={k.value} value={k.value}>{k.emoji} {trUi(k.label)}</option>)}</select></div>
          <div className="sm:col-span-2"><Label className="text-xs"><T>{"Cuisines et spécialités"}</T></Label>
            <div className="mt-1 flex flex-wrap gap-1">{CUISINES.map((c) => { const on = f.cuisines.includes(c); return <button key={c} type="button" aria-pressed={on} onClick={() => set("cuisines", on ? f.cuisines.filter((x) => x !== c) : [...f.cuisines, c].slice(0, 8))}
              className={`rounded-full border px-2 py-0.5 text-xs ${on ? "border-primary bg-primary/10 text-primary" : ""}`}>{c}</button>; })}</div></div>
          <div className="sm:col-span-2"><Label htmlFor="fs-desc"><T>{"Présentation"}</T></Label><Textarea id="fs-desc" rows={3} maxLength={1500} value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} placeholder={trUi("Votre histoire, vos spécialités, l'ambiance")} /></div>
          <div><Label htmlFor="fs-price"><T>{"Gamme de prix"}</T></Label>
            <select id="fs-price" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.price_level} onChange={(e) => set("price_level", Number(e.target.value))}>
              <option value={1}>F · {trUi("petit budget")}</option><option value={2}>FF · {trUi("moyen")}</option><option value={3}>FFF · {trUi("haut de gamme")}</option></select></div>
          <div className="flex flex-wrap items-end gap-3"><Toggle k="halal" label="Halal" /><Toggle k="wifi" label="Wi-Fi" /><Toggle k="air_conditioned" label="Climatisé" /><Toggle k="terrace" label="Terrasse" /><Toggle k="parking" label="Parking" /></div>
        </div>
        <div className="mt-3 flex flex-wrap gap-3">
          <ImgSlot label="Logo" url={f.logo_url} busy={busy === "logo_url"} onFile={(x) => upload(x, "logo_url")} onClear={() => set("logo_url", null)} />
          <ImgSlot label="Couverture" url={f.cover_url} busy={busy === "cover_url"} onFile={(x) => upload(x, "cover_url")} onClear={() => set("cover_url", null)} wide />
          {f.photos.map((u) => <ImgSlot key={u} label="" url={u} onFile={() => undefined} onClear={() => set("photos", f.photos.filter((x) => x !== u))} />)}
          {f.photos.length < 12 && <ImgSlot label="Photo de la salle, des plats" url={null} busy={busy === "photos"} onFile={(x) => upload(x, "photos")} />}
        </div>
      </Box>

      <Box title="Adresse">
        <div className="grid gap-3 sm:grid-cols-3">
          <div><Label htmlFor="fs-country"><T>{"Pays"}</T></Label>
            <select id="fs-country" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.country} onChange={(e) => set("country", e.target.value)}>{COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></div>
          <div><Label htmlFor="fs-city"><T>{"Ville"}</T></Label><Input id="fs-city" value={f.city} maxLength={80} onChange={(e) => set("city", e.target.value)} /></div>
          <div><Label htmlFor="fs-district"><T>{"Quartier"}</T></Label><Input id="fs-district" value={f.district ?? ""} maxLength={80} onChange={(e) => set("district", e.target.value)} /></div>
          <div className="sm:col-span-2"><Label htmlFor="fs-addr"><T>{"Adresse (placez l'épingle sur la carte)"}</T></Label>
            <PlacePicker id="fs-addr" value={f.address} onChange={(v) => set("address", v)} point={point} onPoint={setPoint} /></div>
          <div><Label htmlFor="fs-land"><T>{"Repère"}</T></Label><Input id="fs-land" value={f.landmark ?? ""} maxLength={200} onChange={(e) => set("landmark", e.target.value)} placeholder={trUi("En face de la pharmacie…")} /></div>
        </div>
      </Box>

      <Box title="Horaires d'ouverture">
        <div className="space-y-1">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => {
            const r = f.opening_hours[String(d)] ?? [];
            return (
              <div key={d} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-20">{trUi(DAY_NAMES[d])}</span>
                {r.length === 0 && <span className="text-xs text-muted-foreground"><T>{"Fermé"}</T></span>}
                {r.map(([a, b], i) => <span key={i} className="flex items-center gap-1">
                  <Input type="time" className="h-8 w-24" value={a} onChange={(e) => setDay(d, r.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} aria-label={trUi("Ouverture")} />–
                  <Input type="time" className="h-8 w-24" value={b} onChange={(e) => setDay(d, r.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} aria-label={trUi("Fermeture")} />
                  <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={trUi("Retirer")} onClick={() => setDay(d, r.filter((_, j) => j !== i))}><Trash2 className="h-3 w-3" /></Button></span>)}
                {r.length < 3 && <Button size="sm" variant="ghost" onClick={() => setDay(d, [...r, r.length ? ["18:00", "23:00"] : ["08:00", "22:00"]])}>+ <T>{"plage"}</T></Button>}
                {r.length > 0 && <Button size="sm" variant="ghost" className="text-xs" onClick={() => copyAll(d)}><T>{"Copier sur toute la semaine"}</T></Button>}
              </div>
            );
          })}
          <p className="text-xs text-muted-foreground"><T>{"Heure locale du pays. Après minuit : ouvrez par ex. 18:00–23:59 puis 00:00–02:00 le jour suivant."}</T></p>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div><Label htmlFor="fs-closed"><T>{"Fermeture exceptionnelle jusqu'au"}</T></Label><Input id="fs-closed" type="date" value={f.closed_until ?? ""} onChange={(e) => set("closed_until", e.target.value || null)} /></div>
          <div><Label htmlFor="fs-cnote"><T>{"Message"}</T></Label><Input id="fs-cnote" value={f.closed_note ?? ""} maxLength={200} onChange={(e) => set("closed_note", e.target.value)} placeholder={trUi("Congés, travaux…")} /></div>
        </div>
      </Box>

      <Box title="Commandes et paiement">
        <div className="flex flex-wrap gap-2">{MODES.map((m) => { const on = f.modes.includes(m.value); return (
          <button key={m.value} type="button" aria-pressed={on} onClick={() => set("modes", on ? f.modes.filter((x) => x !== m.value) : [...f.modes, m.value])}
            className={`rounded-xl border px-3 py-2 text-sm ${on ? "border-primary bg-primary/10 font-semibold text-primary" : ""}`}>{m.emoji} <T>{m.label}</T></button>); })}</div>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <div><Label htmlFor="fs-prep"><T>{"Préparation (min)"}</T></Label><Input id="fs-prep" type="number" min={2} max={240} value={f.prep_minutes} onChange={(e) => set("prep_minutes", Number(e.target.value))} /></div>
          <div><Label htmlFor="fs-min"><T>{"Commande minimum"}</T></Label><Input id="fs-min" type="number" min={0} value={f.min_order} onChange={(e) => set("min_order", Number(e.target.value))} /></div>
          <div><Label htmlFor="fs-tables"><T>{"Nombre de tables"}</T></Label><Input id="fs-tables" type="number" min={0} max={500} value={f.tables_count} onChange={(e) => set("tables_count", Number(e.target.value))} /></div>
          <div className="flex flex-col justify-end gap-1"><Toggle k="accepts_preorder" label="Précommandes acceptées" /><Toggle k="allow_pay_later" label="Paiement à la fin (à table)" /></div>
        </div>
        {f.modes.includes("livraison") && <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div><Label htmlFor="fs-radius"><T>{"Rayon de livraison (km)"}</T></Label><Input id="fs-radius" type="number" min={1} max={60} value={f.delivery_radius_km} onChange={(e) => set("delivery_radius_km", Number(e.target.value))} /></div>
          <div><Label htmlFor="fs-veh"><T>{"Véhicule du livreur"}</T></Label>
            <select id="fs-veh" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.vehicle} onChange={(e) => set("vehicle", e.target.value)}>
              <option value="moto">🛵 Moto</option><option value="tricycle">🛺 Tricycle</option><option value="voiture">🚗 {trUi("Voiture")}</option><option value="camionnette">🚐 {trUi("Camionnette")}</option></select></div>
          <p className="text-xs text-muted-foreground sm:col-span-2"><T>{"Livraison par les livreurs MIYASHI au tarif normal au km, payée par le client dans l'app. Le livreur montre son code agent au comptoir, le client donne son code à la réception."}</T></p>
        </div>}
        <p className="mt-2 text-xs text-muted-foreground"><T>{"Tous les paiements se font dans l'app, jamais en espèces. Vous êtes payé à la remise du repas, moins la commission MIYASHI (5 % en livraison et à emporter, 2 % à table)."}</T></p>
      </Box>

      <Box title="Réservations, traiteur et fidélité">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-2"><Toggle k="takes_reservations" label="Réservation de table" />
            {f.takes_reservations && <div><Label htmlFor="fs-dep" className="text-xs"><T>{"Acompte par réservation (0 = sans)"}</T></Label><Input id="fs-dep" type="number" min={0} value={f.reservation_deposit} onChange={(e) => set("reservation_deposit", Number(e.target.value))} /></div>}</div>
          <div><Toggle k="does_catering" label="Service traiteur (mariages, baptêmes…)" /></div>
          <div className="space-y-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.loyalty_every != null} onChange={(e) => set("loyalty_every", e.target.checked ? 10 : null)} /><T>{"Carte de fidélité"}</T></label>
            {f.loyalty_every != null && <div className="flex gap-2">
              <div><Label htmlFor="fs-every" className="text-xs"><T>{"Tous les … repas"}</T></Label><Input id="fs-every" type="number" min={3} max={30} value={f.loyalty_every} onChange={(e) => set("loyalty_every", Number(e.target.value))} /></div>
              <div><Label htmlFor="fs-val" className="text-xs"><T>{"Offert (FCFA)"}</T></Label><Input id="fs-val" type="number" min={0} value={f.loyalty_value} onChange={(e) => set("loyalty_value", Number(e.target.value))} /></div></div>}</div>
        </div>
      </Box>

      <div className="flex justify-end"><Button size="lg" disabled={!!busy} onClick={() => save()}>{busy === "save" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}<T>{"Enregistrer les réglages"}</T></Button></div>

      <Box title="QR codes">
        <div className="flex flex-wrap items-end gap-2">
          <div><Label htmlFor="fs-qr" className="text-xs"><T>{"Tables à imprimer"}</T></Label><Input id="fs-qr" type="number" min={1} max={60} className="w-24" value={tables} onChange={(e) => setTables(e.target.value)} /></div>
          <Button variant="outline" onClick={printTables}><QrCode className="mr-1 h-4 w-4" /><T>{"QR de chaque table"}</T></Button>
          <Button variant="outline" onClick={printShop}><Printer className="mr-1 h-4 w-4" /><T>{"Affiche de la carte"}</T></Button>
          <Button variant="ghost" onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/restaurant/${f.slug}`); toast.success(trUi("Lien copié")); }}><Copy className="mr-1 h-4 w-4" /><T>{"Copier le lien"}</T></Button>
        </div>
        <p className="mt-1 text-xs text-muted-foreground"><T>{"Le client scanne le QR de sa table, commande et paie dans l'app (maintenant ou à la fin). La commande arrive en cuisine avec le numéro de table."}</T></p>
      </Box>

      {owner && <Box title="Certificat d'hygiène">
        <p className="text-sm">{f.hygiene_status === "verified" ? <span className="flex items-center gap-1 text-emerald-700"><BadgeCheck className="h-4 w-4" /><T>{"Vérifié : le badge « Hygiène vérifiée » est affiché."}</T></span>
          : f.hygiene_status === "pending" ? trUi("Document en cours de vérification.") : f.hygiene_status === "rejected" ? `${trUi("Refusé")} : ${f.hygiene_note ?? ""}` : trUi("Envoyez votre autorisation d'ouverture, certificat sanitaire ou attestation des services d'hygiène.")}</p>
        {f.hygiene_status !== "verified" && <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted">
          {busy === "hyg" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCheck2 className="h-4 w-4" />}<T>{"Envoyer le document (PDF ou photo)"}</T>
          <input type="file" accept="application/pdf,image/*" className="sr-only" onChange={(e) => hygiene(e.target.files?.[0])} /></label>}
      </Box>}

      {staff && <Box title="Équipe">
        <ul className="divide-y text-sm">{staff.length === 0 && <li className="py-1 text-xs text-muted-foreground"><T>{"Personne pour l'instant."}</T></li>}
          {staff.map((s) => <li key={s.user_id} className="flex items-center justify-between py-1.5"><span>{s.name ?? "—"} · <T>{STAFF_ROLES[s.role] ?? s.role}</T></span>
            {owner && <Button size="sm" variant="ghost" onClick={async () => { if (!window.confirm(trUi("Retirer cette personne de l'équipe ?"))) return; try { await frpc("food_remove_staff", { p_place: f.id, p_user: s.user_id }); reload(); } catch (e) { toast.error(errMsg(e)); } }}><T>{"Retirer"}</T></Button>}</li>)}</ul>
        {owner && <>
          <div className="mt-2 flex flex-wrap gap-2">{(["manager", "cashier", "kitchen", "waiter"] as const).map((r) => <Button key={r} size="sm" variant="outline" onClick={() => invite(r)}><UserPlus className="mr-1 h-4 w-4" />{trUi(STAFF_ROLES[r])}</Button>)}</div>
          {invites && invites.length > 0 && <p className="mt-2 text-xs text-muted-foreground"><T>{"Codes en attente"}</T> : {invites.map((i) => `${i.code} (${trUi(STAFF_ROLES[i.role])})`).join(", ")}</p>}
          <p className="mt-1 text-xs text-muted-foreground"><T>{"L'employé saisit le code sur la page Restaurants > Rejoindre une équipe. Caisse : commandes et encaissement ; Cuisine : écran cuisine, ruptures, plats du jour ; Serveur : commandes et réservations ; Gérant : tout sauf l'équipe."}</T></p>
        </>}
      </Box>}
    </div>
  );
}

const Box = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="rounded-2xl border bg-card p-4"><h3 className="mb-3 font-semibold"><T>{title}</T></h3>{children}</section>
);

function ImgSlot({ label, url, busy, onFile, onClear, wide }: { label: string; url: string | null; busy?: boolean; onFile: (f: File | undefined) => void; onClear?: () => void; wide?: boolean }) {
  const { t: trUi } = useT();
  return (
    <div className={`relative ${wide ? "w-48" : "w-24"} h-24`}>
      <label className="flex h-full w-full cursor-pointer items-center justify-center overflow-hidden rounded-xl border bg-muted text-center text-[11px] text-muted-foreground">
        {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : <span className="px-1"><Camera className="mx-auto h-4 w-4" />{trUi(label)}</span>}
        {busy && <Loader2 className="absolute h-5 w-5 animate-spin" />}
        {!url && <input type="file" accept="image/*" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />}
      </label>
      {url && onClear && <button type="button" onClick={onClear} aria-label={trUi("Retirer la photo")} className="absolute -right-1 -top-1 rounded-full bg-background p-1 shadow"><Trash2 className="h-3 w-3" /></button>}
    </div>
  );
}
