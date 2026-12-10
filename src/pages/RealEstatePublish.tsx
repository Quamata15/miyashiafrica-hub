// Detailed editor for a property listing: transaction, type, place (GPS), price and entry costs, size, comfort,
// amenities, photos, plan, video, documents checked privately by MIYASHI. Publication is checked before going online.
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { FileUp, ImagePlus, Loader2, LocateFixed, Star, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { uploadFile } from "@/lib/upload";
import { AMENITIES, CONDITION, DOC_TYPES, FURNISHED, rrpc, TRANSACTIONS, TYPES } from "@/lib/realestate";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { T, useT } from "@/lib/i18n";

type Form = Record<string, string | number | boolean | string[] | null>;
const EMPTY: Form = { transaction: "rent", property_type: "apartment", title: "", description: "", country: "TG", city: "", district: "", landmark: "", lat: null, lng: null,
  price: "", price_period: "night", negotiable: false, charges_monthly: "", deposit_months: 2, advance_months: 3, agency_fee: "", surface_m2: "", land_m2: "",
  rooms: "", bedrooms: "", bathrooms: "", floor: "", total_floors: "", year_built: "", furnished: "unfurnished", condition: "good", amenities: [],
  title_document: "", photos: [], video_url: "", floor_plan_url: "", available_from: "", min_stay_nights: 1, max_guests: "", agency_id: "" };

export default function RealEstatePublish() {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const id = params.get("id");
  const [f, setF] = useState<Form>(EMPTY);
  const [busy, setBusy] = useState(false), [upl, setUpl] = useState(false), [loaded, setLoaded] = useState(!id);
  const [agency, setAgency] = useState<{ id: string; name: string; status: string } | null>(null);
  const [docs, setDocs] = useState<{ type: string; status: string; note: string | null }[]>([]), [docType, setDocType] = useState("titre_foncier");
  const set = (k: string, v: Form[string]) => setF((o) => ({ ...o, [k]: v }));

  useEffect(() => {
    rrpc<{ agency: { id: string; name: string; status: string } | null; listings: { id: string; documents: { type: string; status: string; note: string | null }[] }[] }>("re_owner_space")
      .then((s) => { setAgency(s.agency); if (id) setDocs(s.listings.find((x) => x.id === id)?.documents ?? []); }).catch(() => undefined);
    if (!id) return;
    (supabase.from("re_listings" as never).select("*").eq("id", id).maybeSingle() as unknown as Promise<{ data: Form | null }>).then(({ data }) => {
      if (data) setF({ ...EMPTY, ...Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v ?? (Array.isArray(EMPTY[k]) ? [] : typeof EMPTY[k] === "boolean" ? false : "")])) });
      setLoaded(true);
    });
  }, [id]);

  const photos = (f.photos as string[]) ?? [], amen = (f.amenities as string[]) ?? [];
  const tx = f.transaction as string, land = f.property_type === "land";
  const addPhotos = async (files: FileList | null) => {
    if (!files || !user) return;
    setUpl(true);
    try { const urls = await Promise.all(Array.from(files).slice(0, 20 - photos.length).map((x) => uploadFile("product-media", user.id, x))); set("photos", [...photos, ...urls]); }
    catch (e) { toast.error(errMsg(e)); } finally { setUpl(false); }
  };
  const addPlan = async (file: File | undefined) => {
    if (!file || !user) return;
    setUpl(true);
    try { set("floor_plan_url", await uploadFile("product-media", user.id, file)); } catch (e) { toast.error(errMsg(e)); } finally { setUpl(false); }
  };
  const addDoc = async (file: File | undefined) => {
    if (!file || !user || !id) return;
    setUpl(true);
    try {
      const path = await uploadFile("property-documents", user.id, file, { publicUrl: false });
      await rrpc("re_submit_document", { p_listing: id, p_type: docType, p_path: path });
      setDocs((d) => [...d, { type: docType, status: "pending", note: null }]);
      toast.success("Document envoyé : seule l'équipe MIYASHI le voit");
    } catch (e) { toast.error(errMsg(e)); } finally { setUpl(false); }
  };
  const locate = () => navigator.geolocation?.getCurrentPosition((p) => { set("lat", +p.coords.latitude.toFixed(6)); set("lng", +p.coords.longitude.toFixed(6)); toast.success("Position enregistrée (montrée à ≈ 300 m près)"); },
    () => toast.error("Position indisponible"), { enableHighAccuracy: true, timeout: 10000 });

  const save = async (submit: boolean) => {
    setBusy(true);
    try {
      const r = await rrpc<{ id: string; ref: string; status: string; masked: boolean; review: boolean }>("re_save_listing", { p: { ...f, id, submit } });
      if (r.masked) toast.message("Numéros et liens retirés : le contact passe par la messagerie MIYASHI.");
      if (!submit) { toast.success("Brouillon enregistré"); if (!id) nav(`/immobilier/publier?id=${r.id}`, { replace: true }); return; }
      toast.success(r.status === "published" ? "Annonce en ligne 🎉" : r.review ? "Annonce envoyée en vérification (contrôle automatique)" : "Annonce envoyée : l'équipe MIYASHI la vérifie rapidement");
      nav(`/immobilier/annonce/${r.ref}`);
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  if (!loaded) return <PageShell title={trUi("Annonce immobilière")}><div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></PageShell>;
  const num = (k: string, label: string, opts: { min?: number; step?: number; suffix?: string } = {}) => (
    <div><Label className="text-xs"><T>{label}</T>{opts.suffix ? ` (${opts.suffix})` : ""}</Label><Input type="number" inputMode="decimal" min={opts.min ?? 0} step={opts.step} value={(f[k] as string | number) ?? ""} onChange={(e) => set(k, e.target.value)} /></div>
  );
  const price = Number(f.price) || 0;
  const entry = tx === "rent" ? price * (Number(f.deposit_months) + Number(f.advance_months)) + (Number(f.agency_fee) || 0) : 0;

  return (
    <PageShell title={id ? "Modifier l'annonce" : "Publier une annonce immobilière"} description="Plus l'annonce est complète, plus elle est vue. Contact, visites et paiements passent par l'app.">
      <div className="space-y-4">
        <Card><CardHeader className="pb-2"><CardTitle className="text-base"><T>{"1. Le bien"}</T></CardTitle></CardHeader><CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">{TRANSACTIONS.map((t) => <Button key={t.value} type="button" size="sm" variant={tx === t.value ? "default" : "outline"} onClick={() => set("transaction", t.value)}><T>{t.label}</T></Button>)}</div>
          <div className="flex flex-wrap gap-1">{TYPES.map((t) => <button key={t.value} type="button" onClick={() => set("property_type", t.value)}
            className={`rounded-full border px-3 py-1 text-sm ${f.property_type === t.value ? "border-primary bg-primary/10 font-semibold text-primary" : "hover:bg-muted"}`}><T>{t.label}</T></button>)}</div>
          <div><Label className="text-xs"><T>{"Titre"}</T></Label><Input value={f.title as string} maxLength={120} onChange={(e) => set("title", e.target.value)} placeholder={trUi("Ex. : Appartement 3 pièces carrelé à Bè Kpota")} /></div>
          <div><Label className="text-xs"><T>{"Description détaillée"}</T></Label><Textarea rows={6} maxLength={5000} value={f.description as string} onChange={(e) => set("description", e.target.value)}
            placeholder={trUi("Pièces, état, eau et électricité, voisinage, accès, conditions… (sans numéro de téléphone : il serait masqué)")} />
            <p className="text-right text-xs text-muted-foreground">{(f.description as string).length} / 5000</p></div>
          {agency && agency.status === "approved" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.agency_id} onChange={(e) => set("agency_id", e.target.checked ? agency.id : "")} /><T>{"Publier au nom de l'agence"}</T>{" "}{agency.name}</label>}
        </CardContent></Card>

        <Card><CardHeader className="pb-2"><CardTitle className="text-base"><T>{"2. Emplacement"}</T></CardTitle></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2">
          <div><Label className="text-xs"><T>{"Ville"}</T></Label><Input value={f.city as string} onChange={(e) => set("city", e.target.value)} placeholder={trUi("Lomé")} /></div>
          <div><Label className="text-xs"><T>{"Quartier"}</T></Label><Input value={f.district as string} onChange={(e) => set("district", e.target.value)} placeholder={trUi("Agoè, Bè, Tokoin…")} /></div>
          <div className="sm:col-span-2"><Label className="text-xs"><T>{"Repère (montré au public)"}</T></Label><Input value={(f.landmark as string) ?? ""} onChange={(e) => set("landmark", e.target.value)} placeholder={trUi("Ex. : derrière la pharmacie du carrefour")} /></div>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2"><Button type="button" variant="outline" size="sm" onClick={locate}><LocateFixed className="mr-1 h-4 w-4" /><T>{"Je suis sur place : prendre la position"}</T></Button>
            {f.lat && <span className="text-xs text-muted-foreground"><T>{"Position enregistrée · montrée à ≈ 300 m près au public"}</T></span>}</div>
        </CardContent></Card>

        <Card><CardHeader className="pb-2"><CardTitle className="text-base"><T>{"3. Prix et conditions"}</T></CardTitle></CardHeader><CardContent className="grid gap-3 sm:grid-cols-3">
          <div><Label className="text-xs">{tx === "sale" ? trUi("Prix de vente") : tx === "rent" ? trUi("Loyer mensuel") : trUi("Prix")} {" "}<T>{"(FCFA)"}</T></Label><Input type="number" min={0} value={f.price as string} onChange={(e) => set("price", e.target.value)} /></div>
          {tx === "short_stay" && <div><Label className="text-xs"><T>{"Par"}</T></Label><select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.price_period as string} onChange={(e) => set("price_period", e.target.value)}><option value="night">{trUi("Nuit")}</option><option value="week">{trUi("Semaine")}</option></select></div>}
          {tx === "rent" && <>{num("advance_months", "Avance", { suffix: "mois", step: 1 })}{num("deposit_months", "Caution", { suffix: "mois", step: 1 })}{num("charges_monthly", "Charges / mois", { suffix: "FCFA" })}</>}
          {tx !== "short_stay" && num("agency_fee", "Frais d'agence", { suffix: "FCFA" })}
          {tx === "short_stay" && <>{num("min_stay_nights", "Séjour minimum", { min: 1, suffix: "nuits" })}{num("max_guests", "Voyageurs max", { min: 1 })}</>}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.negotiable} onChange={(e) => set("negotiable", e.target.checked)} /><T>{"Prix à débattre"}</T></label>
          <div><Label className="text-xs"><T>{"Disponible à partir du"}</T></Label><Input type="date" value={(f.available_from as string) ?? ""} onChange={(e) => set("available_from", e.target.value)} /></div>
          {tx === "rent" && price > 0 && <p className="rounded-xl bg-muted p-2 text-xs sm:col-span-3"><T>{"Le locataire paiera"}</T>{" "}<b>{fcfa(entry)}</b> {" "}<T>{"dans l'app à l'entrée : l'avance et les frais vous sont versés à la remise des clés (commission MIYASHI déduite), la caution reste bloquée et est rendue à la sortie selon l'état des lieux."}</T></p>}
          {tx === "sale" && price > 0 && <p className="rounded-xl bg-muted p-2 text-xs sm:col-span-3"><T>{"L'acheteur verse 10 % d'acompte ("}</T>{fcfa(Math.round(price * 0.1))}<T>{") dans l'app, bloqué jusqu'à la signature chez le notaire."}</T></p>}
        </CardContent></Card>

        <Card><CardHeader className="pb-2"><CardTitle className="text-base"><T>{"4. Surface et confort"}</T></CardTitle></CardHeader><CardContent className="grid gap-3 sm:grid-cols-4">
          {!land && num("surface_m2", "Surface habitable", { suffix: "m²" })}
          {num("land_m2", "Terrain", { suffix: "m²" })}
          {!land && <>{num("rooms", "Pièces")}{num("bedrooms", "Chambres")}{num("bathrooms", "Salles d'eau")}{num("floor", "Étage (0 = RDC)")}{num("total_floors", "Étages de l'immeuble")}{num("year_built", "Année de construction", { min: 1900 })}</>}
          {!land && <div><Label className="text-xs"><T>{"Ameublement"}</T></Label><select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.furnished as string} onChange={(e) => set("furnished", e.target.value)}>
            {Object.entries(FURNISHED).map(([v, l]) => <option key={v} value={v}>{trUi(l)}</option>)}</select></div>}
          <div><Label className="text-xs"><T>{"État"}</T></Label><select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.condition as string} onChange={(e) => set("condition", e.target.value)}>
            {Object.entries(CONDITION).map(([v, l]) => <option key={v} value={v}>{trUi(l)}</option>)}</select></div>
          <div><Label className="text-xs"><T>{"Document du bien"}</T></Label><select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={(f.title_document as string) ?? ""} onChange={(e) => set("title_document", e.target.value)}>
            <option value="">—</option>{["titre_foncier", "permis_habiter", "logement", "convention", "attestation_vente", "bail", "autre"].map((d) => <option key={d} value={d}>{DOC_TYPES[d]}</option>)}</select></div>
          <div className="sm:col-span-4">{[...new Set(AMENITIES.map((a) => a.group))].map((g) => (
            <div key={g} className="mb-2"><p className="text-xs font-semibold text-muted-foreground">{g}</p><div className="mt-1 flex flex-wrap gap-1">
              {AMENITIES.filter((a) => a.group === g).map((a) => <button key={a.value} type="button" onClick={() => set("amenities", amen.includes(a.value) ? amen.filter((x) => x !== a.value) : [...amen, a.value])}
                className={`rounded-full border px-3 py-1 text-xs ${amen.includes(a.value) ? "border-primary bg-primary/10 font-semibold text-primary" : "hover:bg-muted"}`}><T>{a.label}</T></button>)}
            </div></div>))}</div>
        </CardContent></Card>

        <Card><CardHeader className="pb-2"><CardTitle className="text-base"><T>{"5. Photos, plan et vidéo"}</T></CardTitle></CardHeader><CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">{land ? trUi("Photos du terrain conseillées.") : trUi("3 photos minimum, 20 au maximum.")} {" "}<T>{"La première est la photo principale. Les photos déjà publiées par un autre compte sont refusées."}</T></p>
          <div className="flex flex-wrap gap-2">
            {photos.map((p, i) => (
              <div key={p} className="relative">
                <img src={p} alt={`Photo ${i + 1}`} className={`h-24 w-32 rounded-lg object-cover ${i === 0 ? "ring-2 ring-primary" : ""}`} />
                <button type="button" aria-label={trUi("Retirer")} onClick={() => set("photos", photos.filter((x) => x !== p))} className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white"><X className="h-3 w-3" /></button>
                {i > 0 && <button type="button" aria-label={trUi("Photo principale")} onClick={() => set("photos", [p, ...photos.filter((x) => x !== p)])} className="absolute bottom-1 left-1 rounded-full bg-black/60 p-0.5 text-white"><Star className="h-3 w-3" /></button>}
              </div>
            ))}
            {photos.length < 20 && <label className="flex h-24 w-32 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">
              {upl ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}<T>{"Ajouter"}</T><input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => addPhotos(e.target.files)} /></label>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label className="text-xs"><T>{"Plan (image)"}</T></Label><div className="flex items-center gap-2"><Input type="file" accept="image/*" onChange={(e) => addPlan(e.target.files?.[0])} />{f.floor_plan_url && <a className="text-xs text-primary underline" href={f.floor_plan_url as string} target="_blank" rel="noreferrer"><T>{"voir"}</T></a>}</div></div>
            <div><Label className="text-xs"><T>{"Vidéo YouTube (facultatif)"}</T></Label><Input value={(f.video_url as string) ?? ""} onChange={(e) => set("video_url", e.target.value)} placeholder="https://youtube.com/…" /></div>
          </div>
        </CardContent></Card>

        <Card><CardHeader className="pb-2"><CardTitle className="text-base"><T>{"6. Documents (privés)"}</T></CardTitle></CardHeader><CardContent className="space-y-2 text-sm">
          <p className="text-xs text-muted-foreground"><T>{"Titre foncier, permis, mandat… Ils ne sont jamais publiés : l'équipe MIYASHI les vérifie et votre annonce affiche « Documents vérifiés »."}</T></p>
          {!id ? <p className="text-xs"><T>{"Enregistrez d'abord l'annonce (brouillon) pour ajouter des documents."}</T></p> : <div className="flex flex-wrap items-center gap-2">
            <select className="h-10 rounded-md border bg-background px-2" value={docType} onChange={(e) => setDocType(e.target.value)}>{Object.entries(DOC_TYPES).map(([v, l]) => <option key={v} value={v}>{trUi(l)}</option>)}</select>
            <label className="inline-flex h-10 cursor-pointer items-center rounded-md border px-3"><FileUp className="mr-1 h-4 w-4" /><T>{"Envoyer (PDF ou photo)"}</T><input type="file" accept="application/pdf,image/*" className="sr-only" onChange={(e) => addDoc(e.target.files?.[0])} /></label>
          </div>}
          {docs.map((d, i) => <p key={i} className="text-xs">{DOC_TYPES[d.type] ?? d.type} : {d.status === "approved" ? trUi("✅ vérifié") : d.status === "rejected" ? `refusé${d.note ? ` (${d.note})` : ""}` : trUi("en vérification")}</p>)}
        </CardContent></Card>

        <div className="sticky bottom-16 z-10 flex flex-wrap gap-2 rounded-2xl border bg-background/95 p-3 backdrop-blur md:bottom-2">
          <Button disabled={busy || upl} onClick={() => save(true)}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{id ? trUi("Enregistrer et publier") : trUi("Publier")}</Button>
          <Button variant="outline" disabled={busy || upl} onClick={() => save(false)}><T>{"Enregistrer le brouillon"}</T></Button>
          <Button variant="ghost" asChild><Link to="/immobilier/gestion"><T>{"Mes annonces"}</T></Link></Button>
        </div>
        <p className="text-xs text-muted-foreground"><T>{"Comptes vérifiés (pièce d'identité) et agences validées : publication immédiate. Sinon, l'équipe MIYASHI vérifie l'annonce. L'annonce reste en ligne 90 jours, renouvelable en un clic."}</T></p>
      </div>
    </PageShell>
  );
}
