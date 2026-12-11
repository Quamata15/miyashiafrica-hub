// One property: photos, facts, money to enter, market comparison, documents checked by MIYASHI, host, and the in-app
// actions (favourite, message, visit, application / offer / booking, report). Links to transport, moving, artisans, furniture.
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { BadgeCheck, CalendarClock, CarFront, ChevronLeft, ChevronRight, Eye, FileCheck2, Flag, Heart, Loader2, MapPin, MessageCircle, Pencil, Sofa, Truck, Video, Wrench } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { amenityLabel, APP_STATUS, CONDITION, DEAL_STATUS, DOC_TYPES, entryBreakdown, facts, FURNISHED, mapsLink, periodLabel, REPORT_REASONS, rrpc,
  TRANSACTIONS, typeLabel, VISIT_STATUS, type ListingDetail } from "@/lib/realestate";
import PageShell from "@/components/layout/PageShell";
import SEOHead from "@/components/SEOHead";
import ListingCardView from "@/components/realestate/ListingCardView";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { T, useT } from "@/lib/i18n";
import { useSync } from "@/lib/sync";

type Box = "contact" | "visit" | "apply" | "report" | null;
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);

export default function RealEstateListing() {
  const { t: trUi } = useT();
  const { ref = "" } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const [l, setL] = useState<ListingDetail | null>(null);
  const [idx, setIdx] = useState(0);
  const [box, setBox] = useState<Box>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { rrpc<ListingDetail>("re_listing_public", { p_ref: ref }).then(setL).catch(() => setL({ found: false } as ListingDetail)); }, [ref]);
  useSync(() => load(), { scope: "any" });
  useEffect(load, [load]);

  const need = (b: Box) => { if (!user) { nav(`/auth?next=/immobilier/annonce/${ref}`); return; } setBox(b); };
  const call = async (fn: string, args: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try { const r = await rrpc<Record<string, unknown>>(fn, args); toast.success(ok); setBox(null); load(); return r; }
    catch (e) { toast.error(errMsg(e)); return null; } finally { setBusy(false); }
  };

  if (!l) return <PageShell title={trUi("Annonce")}><div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></PageShell>;
  if (!l.found) return <PageShell title={trUi("Annonce introuvable")}><p className="text-sm text-muted-foreground"><T>{"Cette annonce n'existe pas ou n'est plus en ligne."}</T>{" "}<Link className="text-primary underline" to="/immobilier"><T>{"Voir les annonces"}</T></Link></p></PageShell>;

  const photos = l.photos.length ? l.photos : [];
  const entry = entryBreakdown(l);
  const tx = TRANSACTIONS.find((t) => t.value === l.transaction);
  const closed = l.status !== "published";
  const map = mapsLink(l.lat, l.lng);
  const diff = l.market_median ? Math.round(((l.price - l.market_median) / l.market_median) * 100) : null;

  return (
    <PageShell wide photo={null} title={l.title} description={`${tx?.short} · ${typeLabel(l.property_type)} · ${l.district}, ${l.city} · réf. ${l.ref}`}
      actions={l.can_manage ? <Button variant="outline" asChild><Link to={`/immobilier/publier?id=${l.id}`}><Pencil className="mr-1 h-4 w-4" /><T>{"Modifier"}</T></Link></Button> : undefined}>
      <SEOHead title={`${l.title} – ${l.district}, ${l.city}`} canonical={`/immobilier/annonce/${l.ref}`} image={photos[0]} price={l.price} currency="XOF"
        availability={closed ? "OutOfStock" : "InStock"} description={`${typeLabel(l.property_type)} ${tx?.short.toLowerCase()} à ${l.district}, ${l.city} : ${fcfa(l.price)} ${periodLabel(l.price_period)}. ${facts(l)}`}
        breadcrumbs={[{ name: "Immobilier", url: "/immobilier" }, { name: l.city, url: `/immobilier?city=${encodeURIComponent(l.city)}` }, { name: l.ref, url: `/immobilier/annonce/${l.ref}` }]}
        jsonLd={{ "@context": "https://schema.org", "@type": "RealEstateListing", name: l.title, url: `/immobilier/annonce/${l.ref}`, datePosted: l.published_at, image: photos.slice(0, 5),
          offers: { "@type": "Offer", price: l.price, priceCurrency: "XOF", availability: closed ? "https://schema.org/SoldOut" : "https://schema.org/InStock" },
          about: { "@type": "Accommodation", numberOfRooms: l.rooms ?? undefined, numberOfBedrooms: l.bedrooms ?? undefined, floorSize: l.surface_m2 ? { "@type": "QuantitativeValue", value: l.surface_m2, unitCode: "MTK" } : undefined,
            address: { "@type": "PostalAddress", addressLocality: l.city, addressRegion: l.district, addressCountry: l.country } } }} />

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-4">
          <div className="relative overflow-hidden rounded-2xl bg-muted">
            {photos.length ? <img src={photos[idx]} alt={`${l.title}, photo ${idx + 1}`} className="h-64 w-full object-cover sm:h-96" /> : <div className="h-64" />}
            {photos.length > 1 && <>
              <button aria-label={trUi("Photo précédente")} onClick={() => setIdx((idx - 1 + photos.length) % photos.length)} className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white"><ChevronLeft className="h-5 w-5" /></button>
              <button aria-label={trUi("Photo suivante")} onClick={() => setIdx((idx + 1) % photos.length)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white"><ChevronRight className="h-5 w-5" /></button>
              <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">{idx + 1} / {photos.length}</span>
            </>}
            {closed && <span className="absolute left-2 top-2 rounded-full bg-sky-600 px-3 py-1 text-xs font-semibold text-white">{l.status === "rented" ? trUi("Déjà loué") : l.status === "sold" ? trUi("Vendu") : trUi("Hors ligne")}</span>}
          </div>
          {photos.length > 1 && <div className="flex gap-2 overflow-x-auto pb-1">{photos.map((p, i) => <button key={p} onClick={() => setIdx(i)} aria-label={`Photo ${i + 1}`}><img src={p} alt="" loading="lazy" className={`h-16 w-24 shrink-0 rounded-lg object-cover ${i === idx ? "ring-2 ring-primary" : "opacity-80"}`} /></button>)}</div>}

          <Card><CardContent className="grid gap-x-6 gap-y-2 p-4 text-sm sm:grid-cols-2">
            <Fact k="Type" v={typeLabel(l.property_type)} />
            {l.surface_m2 && <Fact k="Surface habitable" v={`${l.surface_m2} m²`} />}
            {l.land_m2 && <Fact k="Terrain" v={`${l.land_m2} m²`} />}
            {l.rooms != null && <Fact k="Pièces" v={l.rooms} />}
            {l.bedrooms != null && <Fact k="Chambres" v={l.bedrooms} />}
            {l.bathrooms != null && <Fact k="Salles d'eau" v={l.bathrooms} />}
            {l.floor != null && <Fact k="Étage" v={`${l.floor === 0 ? "Rez-de-chaussée" : l.floor}${l.total_floors ? ` sur ${l.total_floors}` : ""}`} />}
            {l.property_type !== "land" && <Fact k="Ameublement" v={FURNISHED[l.furnished]} />}
            <Fact k="État" v={CONDITION[l.condition] ?? l.condition} />
            {l.year_built && <Fact k="Construit en" v={l.year_built} />}
            {l.available_from && <Fact k="Disponible le" v={new Date(l.available_from).toLocaleDateString("fr-FR")} />}
            {l.title_document && <Fact k="Document du bien" v={DOC_TYPES[l.title_document] ?? l.title_document} />}
            {l.transaction === "short_stay" && <><Fact k="Séjour minimum" v={`${l.min_stay_nights ?? 1} nuit(s)`} />{l.max_guests && <Fact k="Voyageurs" v={`${l.max_guests} max`} />}</>}
          </CardContent></Card>

          <div><h2 className="mb-1 font-display text-lg font-semibold"><T>{"Description"}</T></h2><p className="whitespace-pre-line text-sm">{l.description}</p></div>
          {l.amenities.length > 0 && <div><h2 className="mb-1 font-display text-lg font-semibold"><T>{"Équipements"}</T></h2>
            <div className="flex flex-wrap gap-1">{l.amenities.map((a) => <span key={a} className="rounded-full bg-muted px-3 py-1 text-xs">{amenityLabel(a)}</span>)}</div></div>}
          {(l.video_url || l.floor_plan_url) && <div className="flex flex-wrap gap-2">
            {l.video_url && <Button variant="outline" size="sm" asChild><a href={l.video_url} target="_blank" rel="noreferrer"><Video className="mr-1 h-4 w-4" /><T>{"Visite vidéo"}</T></a></Button>}
            {l.floor_plan_url && <Button variant="outline" size="sm" asChild><a href={l.floor_plan_url} target="_blank" rel="noreferrer"><T>{"Voir le plan"}</T></a></Button>}
          </div>}
          <div className="rounded-2xl border p-3 text-sm">
            <p className="flex items-center gap-1 font-semibold"><MapPin className="h-4 w-4" />{l.district}, {l.city}</p>
            {l.landmark && <p className="text-muted-foreground"><T>{"Repère :"}</T>{" "}{l.landmark}</p>}
            <p className="text-xs text-muted-foreground"><T>{"Position approximative (≈ 300 m). L'adresse exacte est donnée à la visite confirmée."}</T></p>
            <div className="mt-2 flex flex-wrap gap-2">
              {map && <Button size="sm" variant="outline" asChild><a href={map} target="_blank" rel="noreferrer"><T>{"Voir le quartier sur la carte"}</T></a></Button>}
              <Button size="sm" variant="outline" asChild><Link to="/transport"><CarFront className="mr-1 h-4 w-4" /><T>{"Y aller en zem ou taxi"}</T></Link></Button>
            </div>
          </div>
          {l.documents.length > 0 && <p className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-100"><FileCheck2 className="h-4 w-4 shrink-0" /><T>{"Documents vérifiés par MIYASHI :"}</T>{" "}{l.documents.map((d) => DOC_TYPES[d] ?? d).join(", ")}.</p>}
          <div className="grid gap-2 sm:grid-cols-3">
            {[["/expedier", Truck, "Déménager avec MIYASHI"], ["/services?q=peintre", Wrench, "Peintre, plombier, ménage"], ["/marketplace?q=meuble", Sofa, "Meubles et électroménager"]].map(([to, Icon, label]) => {
              const I = Icon as typeof Truck;
              return <Link key={to as string} to={to as string} className="flex items-center gap-2 rounded-xl border p-3 text-sm hover:bg-muted"><I className="h-4 w-4 text-primary" />{label as string}</Link>;
            })}
          </div>
        </div>

        <aside className="space-y-3 lg:sticky lg:top-20 lg:self-start">
          <Card><CardContent className="space-y-3 p-4 text-sm">
            <p className="font-display text-2xl font-bold">{fcfa(l.price)} <span className="text-sm font-normal text-muted-foreground">{periodLabel(l.price_period)}</span></p>
            {l.negotiable && <p className="text-xs text-muted-foreground"><T>{"Prix à débattre"}</T></p>}
            {l.charges_monthly > 0 && <p className="text-xs">+ {fcfa(l.charges_monthly)} {" "}<T>{"de charges / mois"}</T></p>}
            {l.price_m2 && <p className="text-xs text-muted-foreground">{fcfa(l.price_m2)} / m²</p>}
            {diff != null && <p className={`text-xs ${diff > 15 ? "text-amber-700" : diff < -15 ? "text-emerald-700" : "text-muted-foreground"}`}>
              {Math.abs(diff) <= 5 ? trUi("Au prix du marché") : diff > 0 ? `${diff} % au-dessus` : `${-diff} % en dessous`} {" "}<T>{"de la moyenne ("}</T>{fcfa(l.market_median!)}<T>{") pour ce type de bien à"}</T>{" "}{l.city}</p>}
            {entry.length > 0 && <div className="space-y-1 rounded-xl bg-muted/60 p-3">
              <p className="font-semibold"><T>{"À l'entrée :"}</T>{" "}{fcfa(l.entry_total ?? 0)}</p>
              {entry.map((e) => <p key={e.label} className="text-xs"><span className="font-medium"><T>{e.label}</T> : {fcfa(e.amount)}</span> <span className="text-muted-foreground">— {e.note}</span></p>)}
              <p className="text-xs text-muted-foreground"><T>{"Payé dans l'app, bloqué par MIYASHI jusqu'à la remise des clés."}</T></p>
            </div>}
            {l.transaction === "sale" && <p className="text-xs text-muted-foreground"><T>{"Acompte de 10 % payé dans l'app et bloqué jusqu'à la signature chez le notaire."}</T></p>}

            {l.my_deal ? <Button className="w-full" asChild><Link to={`/immobilier/mon-espace?contrat=${l.my_deal.id}`}><T>{"Mon contrat"}</T>{" "}{l.my_deal.ref} · {DEAL_STATUS[l.my_deal.status as keyof typeof DEAL_STATUS]}</Link></Button>
              : l.my_application?.status === "submitted" ? <p className="rounded-xl bg-muted p-2 text-center text-xs"><T>{"Demande envoyée ·"}</T>{" "}{APP_STATUS[l.my_application.status]}</p>
              : !closed && !l.can_manage && <Button className="w-full" onClick={() => need("apply")}>{l.transaction === "rent" ? trUi("Postuler pour louer") : l.transaction === "sale" ? trUi("Faire une offre") : trUi("Réserver ce séjour")}</Button>}
            {!closed && !l.can_manage && <div className="grid grid-cols-2 gap-2">
              {l.my_visit ? <p className="col-span-2 rounded-xl bg-muted p-2 text-center text-xs"><T>{"Visite"}</T>{" "}{VISIT_STATUS[l.my_visit.status].toLowerCase()} {" "}<T>{"le"}</T>{" "}{new Date(l.my_visit.at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
                {l.my_visit.proposed_at && <> {" "}<T>{"· autre horaire proposé :"}</T>{" "}<Link className="text-primary underline" to="/immobilier/mon-espace?onglet=visites"><T>{"répondre"}</T></Link></>}</p>
                : <Button variant="outline" onClick={() => need("visit")}><CalendarClock className="mr-1 h-4 w-4" /><T>{"Visiter"}</T></Button>}
              <Button variant="outline" className={l.my_visit ? "col-span-2" : ""} onClick={() => need("contact")}><MessageCircle className="mr-1 h-4 w-4" /><T>{"Écrire"}</T></Button>
            </div>}
            {!l.can_manage && <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={async () => { if (!user) return need(null); const r = await call("re_toggle_favorite", { p_listing: l.id }, "Favoris mis à jour"); void r; }}>
                <Heart className={`mr-1 h-4 w-4 ${l.is_favorite ? "fill-red-500 text-red-500" : ""}`} />{l.is_favorite ? trUi("Dans mes favoris") : trUi("Favori")}</Button>
              <Button variant="ghost" size="sm" onClick={() => need("report")}><Flag className="mr-1 h-4 w-4" /><T>{"Signaler"}</T></Button>
            </div>}
            <p className="flex items-center gap-3 text-xs text-muted-foreground"><span className="flex items-center gap-1"><Eye className="h-3 w-3" />{l.views} {" "}<T>{"vues"}</T></span><span>{l.favorites} {" "}<T>{"favoris"}</T></span>
              {l.published_at && <span><T>{"Publiée le"}</T>{" "}{new Date(l.published_at).toLocaleDateString("fr-FR")}</span>}</p>
          </CardContent></Card>

          <Card><CardContent className="space-y-1 p-4 text-sm">
            {l.agency ? <Link to={`/immobilier/agence/${l.agency.slug}`} className="flex items-center gap-2 font-semibold hover:underline">
              {l.agency.logo_url && <img src={l.agency.logo_url} alt="" className="h-8 w-8 rounded object-cover" />}{l.agency.name}</Link>
              : <p className="font-semibold">{l.host.first_name ?? trUi("Propriétaire")}</p>}
            <p className="text-xs text-muted-foreground">{l.agency ? `Agent : ${l.host.first_name ?? "—"} · agence vérifiée` : trUi("Particulier")}{l.owner_verified ? trUi(" · identité vérifiée") : ""}</p>
            <p className="text-xs text-muted-foreground">{l.host.listings} {" "}<T>{"annonce(s) en ligne ·"}</T>{" "}{l.host.deals} {" "}<T>{"location(s) / vente(s) conclues sur MIYASHI"}</T>{l.host.since ? ` · inscrit en ${new Date(l.host.since).getFullYear()}` : ""}</p>
            {(l.owner_verified || l.agency) && <p className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-300"><BadgeCheck className="h-3 w-3" /><T>{"Vérifié par MIYASHI"}</T></p>}
          </CardContent></Card>
          <p className="text-xs text-muted-foreground"><T>{"Ne payez jamais en espèces ni par transfert hors de l'app. Si on vous le demande, signalez l'annonce : elle est suspendue aussitôt."}</T></p>
        </aside>
      </div>

      {l.similar.length > 0 && <section className="mt-8"><h2 className="mb-2 font-display text-lg font-semibold"><T>{"Biens similaires à"}</T>{" "}{l.city}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{l.similar.map((s) => <ListingCardView key={s.id} l={s} />)}</div></section>}

      <Dialog open={box !== null} onOpenChange={(o) => !o && setBox(null)}>
        <DialogContent className="max-w-md">
          {box === "contact" && <ContactBox busy={busy} onSend={async (m) => { const r = await call("re_contact", { p_listing: l.id, p_message: m }, "Message envoyé"); if (r) nav("/messages"); }} />}
          {box === "visit" && <VisitBox busy={busy} onSend={(at, mode, note) => call("re_request_visit", { p_listing: l.id, p_at: new Date(at).toISOString(), p_mode: mode, p_note: note }, "Demande de visite envoyée")} />}
          {box === "apply" && <ApplyBox l={l} busy={busy} onSend={(p) => call("re_apply", { p_listing: l.id, p }, "Demande envoyée au propriétaire")} />}
          {box === "report" && <ReportBox busy={busy} onSend={(r, d) => call("re_report", { p_listing: l.id, p_reason: r, p_details: d }, "Merci, l'équipe MIYASHI vérifie l'annonce")} />}
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}

const Fact = ({ k, v }: { k: string; v: React.ReactNode }) => <p className="flex justify-between gap-2 border-b border-dashed py-1"><span className="text-muted-foreground">{k}</span><span className="font-medium">{v}</span></p>;

function ContactBox({ busy, onSend }: { busy: boolean; onSend: (m: string) => void }) {
  const [m, setM] = useState("Bonjour, ce bien est-il toujours disponible ? ");
  return <><DialogHeader><DialogTitle><T>{"Écrire au propriétaire"}</T></DialogTitle></DialogHeader>
    <Textarea value={m} onChange={(e) => setM(e.target.value)} rows={4} />
    <p className="text-xs text-muted-foreground"><T>{"Les numéros et liens sont masqués : la discussion et les paiements restent dans l'app."}</T></p>
    <Button disabled={busy || m.trim().length < 5} onClick={() => onSend(m)}><T>{"Envoyer"}</T></Button></>;
}

function VisitBox({ busy, onSend }: { busy: boolean; onSend: (at: string, mode: string, note: string) => void }) {
  const { t: trUi } = useT();
  const [at, setAt] = useState(localInput(new Date(Date.now() + 864e5))), [mode, setMode] = useState("in_person"), [note, setNote] = useState("");
  return <><DialogHeader><DialogTitle><T>{"Demander une visite"}</T></DialogTitle></DialogHeader>
    <div className="space-y-3 text-sm">
      <div><Label><T>{"Date et heure souhaitées"}</T></Label><Input type="datetime-local" value={at} min={localInput(new Date(Date.now() + 2 * 36e5))} onChange={(e) => setAt(e.target.value)} /></div>
      <div className="flex gap-2">{[["in_person", "Sur place"], ["video", "En vidéo"]].map(([v, t]) => <Button key={v} type="button" size="sm" variant={mode === v ? "default" : "outline"} onClick={() => setMode(v)}>{t}</Button>)}</div>
      <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={trUi("Un mot pour le propriétaire (facultatif)")} rows={2} />
      <p className="text-xs text-muted-foreground"><T>{"La visite est gratuite. Ne payez rien pour visiter."}</T></p>
      <Button className="w-full" disabled={busy} onClick={() => onSend(at, mode, note)}><T>{"Envoyer la demande"}</T></Button>
    </div></>;
}

function ApplyBox({ l, busy, onSend }: { l: ListingDetail; busy: boolean; onSend: (p: Record<string, unknown>) => void }) {
  const { t: trUi } = useT();
  const today = new Date().toISOString().slice(0, 10);
  const [start, setStart] = useState(l.available_from && l.available_from > today ? l.available_from : today), [end, setEnd] = useState("");
  const [offer, setOffer] = useState(l.price), [occ, setOcc] = useState(1), [job, setJob] = useState(""), [msg, setMsg] = useState("");
  const nights = start && end ? Math.round((new Date(end).getTime() - new Date(start).getTime()) / 864e5) : 0;
  const rate = l.price_period === "week" ? l.price / 7 : l.price;
  const taken = (l.booked ?? []).some((b) => start && end && b.start < end && start < b.end);
  return <><DialogHeader><DialogTitle>{l.transaction === "rent" ? trUi("Postuler pour louer") : l.transaction === "sale" ? trUi("Faire une offre d'achat") : trUi("Réserver ce séjour")}</DialogTitle></DialogHeader>
    <div className="space-y-3 text-sm">
      {l.transaction === "sale" ? <div><Label><T>{"Votre prix (FCFA)"}</T></Label><Input type="number" value={offer} onChange={(e) => setOffer(Number(e.target.value) || 0)} />
        <p className="mt-1 text-xs text-muted-foreground"><T>{"Si l'offre est acceptée, vous payez 10 % d'acompte ("}</T>{fcfa(Math.round(offer * 0.1))}<T>{") dans l'app, bloqué jusqu'à la signature."}</T></p></div>
        : <div className="grid grid-cols-2 gap-2">
          <div><Label>{l.transaction === "rent" ? trUi("Entrée souhaitée") : trUi("Arrivée")}</Label><Input type="date" min={today} value={start} onChange={(e) => setStart(e.target.value)} /></div>
          {l.transaction === "short_stay" ? <div><Label><T>{"Départ"}</T></Label><Input type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} /></div>
            : <div><Label><T>{"Personnes"}</T></Label><Input type="number" min={1} value={occ} onChange={(e) => setOcc(Number(e.target.value) || 1)} /></div>}
        </div>}
      {l.transaction === "short_stay" && <>
        <div><Label><T>{"Voyageurs"}</T></Label><Input type="number" min={1} max={l.max_guests ?? 50} value={occ} onChange={(e) => setOcc(Number(e.target.value) || 1)} /></div>
        {nights > 0 && <p className="font-semibold">{nights} {" "}<T>{"nuit(s) ·"}</T>{" "}{fcfa(Math.round(rate * nights))} {" "}<T>{"à payer dans l'app après accord"}</T></p>}
        {taken && <p className="text-xs text-red-600"><T>{"Ces dates sont déjà réservées."}</T></p>}
      </>}
      {l.transaction === "rent" && <div><Label><T>{"Profession"}</T></Label><Input value={job} onChange={(e) => setJob(e.target.value)} placeholder={trUi("Ex. : enseignante, commerçant…")} /></div>}
      <Textarea value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={trUi("Présentez-vous en quelques mots")} rows={3} />
      <Button className="w-full" disabled={busy || taken || (l.transaction === "short_stay" && nights < 1)} onClick={() => onSend({ start_date: l.transaction === "sale" ? null : start, end_date: end || null,
        offer_amount: l.transaction === "sale" ? offer : null, occupants: occ, profession: job, message: msg })}><T>{"Envoyer"}</T></Button>
    </div></>;
}

function ReportBox({ busy, onSend }: { busy: boolean; onSend: (r: string, d: string) => void }) {
  const { t: trUi } = useT();
  const [r, setR] = useState("arnaque"), [d, setD] = useState("");
  return <><DialogHeader><DialogTitle><T>{"Signaler l'annonce"}</T></DialogTitle></DialogHeader>
    <div className="space-y-2 text-sm">
      {Object.entries(REPORT_REASONS).map(([k, v]) => <label key={k} className="flex items-center gap-2"><input type="radio" name="reason" checked={r === k} onChange={() => setR(k)} />{v}</label>)}
      <Textarea value={d} onChange={(e) => setD(e.target.value)} placeholder={trUi("Détails (facultatif)")} rows={2} />
      <Button className="w-full" variant="destructive" disabled={busy} onClick={() => onSend(r, d)}><T>{"Envoyer le signalement"}</T></Button>
    </div></>;
}
