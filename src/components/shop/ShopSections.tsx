// Public sections of a business page, and the blocks of each trade (menu, rooms, listings, tickets).
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { fcfa } from "@/lib/prefs";
import { DAYS, type Hours } from "@/lib/hours";
import type { Section } from "@/lib/trades";
import ReviewsList from "@/components/reviews/ReviewsList";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { BedDouble, Clock, Home, MapPin, Ticket, Timer } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";

type Shop = Tables<"shops">;

export function ShopSections({ shop }: { shop: Shop }) {
  const sections = (Array.isArray(shop.sections) ? shop.sections : []) as Section[];
  if (!sections.length) return null;
  return (
    <div className="mt-8 space-y-8">
      {sections.map((s, i) => {
        const title = s.title || undefined;
        switch (s.type) {
          case "about": case "cta": case "team":
            if (!s.text && !s.images?.length) return null;
            return (
              <section key={i} className={s.type === "cta" ? "rounded-2xl border border-primary/30 bg-primary/5 p-5" : ""}>
                {title && <h2 className="mb-2 text-xl font-display font-bold">{title}</h2>}
                {s.text && <p className="max-w-3xl whitespace-pre-line text-muted-foreground">{s.text}</p>}
                {!!s.images?.length && <div className="mt-3 flex gap-3 overflow-x-auto">{s.images.map((u) => <img key={u} src={u} alt="" loading="lazy" className="h-28 w-28 shrink-0 rounded-xl object-cover" />)}</div>}
              </section>
            );
          case "gallery":
            if (!s.images?.length) return null;
            return (
              <section key={i}>
                {title && <h2 className="mb-3 text-xl font-display font-bold">{title}</h2>}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{s.images.map((u) => <img key={u} src={u} alt="" loading="lazy" className="aspect-square w-full rounded-xl object-cover" />)}</div>
              </section>
            );
          case "faq":
            if (!s.items?.length) return null;
            return (
              <section key={i}>
                <h2 className="mb-2 text-xl font-display font-bold">{title ?? "Questions fréquentes"}</h2>
                <Accordion type="single" collapsible className="max-w-3xl">
                  {s.items.filter((it) => it.q).map((it, k) => (
                    <AccordionItem key={k} value={`q${k}`}><AccordionTrigger className="text-left">{it.q}</AccordionTrigger><AccordionContent className="text-muted-foreground">{it.a}</AccordionContent></AccordionItem>
                  ))}
                </Accordion>
              </section>
            );
          case "services":
            if (!s.items?.length) return null;
            return (
              <section key={i}>
                <h2 className="mb-2 text-xl font-display font-bold">{title ?? "Ce que nous proposons"}</h2>
                <ul className="grid max-w-3xl gap-1.5 sm:grid-cols-2">{s.items.filter((it) => it.label).map((it, k) => <li key={k} className="rounded-lg border bg-card px-3 py-2 text-sm">{it.label}</li>)}</ul>
              </section>
            );
          case "hours": {
            const h = (shop.opening_hours ?? {}) as Hours;
            if (!Object.keys(h).length) return null;
            return (
              <section key={i}>
                <h2 className="mb-2 flex items-center gap-2 text-xl font-display font-bold"><Clock className="h-5 w-5" />Horaires</h2>
                <dl className="grid max-w-md grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  {DAYS.map(([k, label]) => <div key={k} className="contents"><dt className="text-muted-foreground">{label}</dt><dd>{h[k]?.map((r) => r.join(" – ")).join(", ") ?? "Fermé"}</dd></div>)}
                </dl>
              </section>
            );
          }
          case "map":
            if (shop.lat == null || shop.lng == null) return null;
            return (
              <section key={i}>
                <h2 className="mb-2 flex items-center gap-2 text-xl font-display font-bold"><MapPin className="h-5 w-5" />Nous trouver</h2>
                <p className="text-sm text-muted-foreground">{[shop.store_pickup_address, shop.city].filter(Boolean).join(" — ")}</p>
                <Button variant="outline" size="sm" className="mt-2" asChild>
                  <a href={`https://www.openstreetmap.org/?mlat=${shop.lat}&mlon=${shop.lng}#map=17/${shop.lat}/${shop.lng}`} target="_blank" rel="noreferrer">Ouvrir le plan</a>
                </Button>
              </section>
            );
          case "reviews":
            return <section key={i}><h2 className="mb-2 text-xl font-display font-bold">Avis clients</h2><ReviewsList userId={shop.owner_id} /></section>;
          default: return null;
        }
      })}
    </div>
  );
}

type MenuItem = { id: string; title: string; price: number; images: string[] | null; menu_section: string | null; prep_minutes: number | null; description: string | null; stock: number | null };

/** Restaurant menu grouped by section, with preparation time. */
export function RestaurantMenu({ ownerId }: { ownerId: string }) {
  const [items, setItems] = useState<MenuItem[] | null>(null);
  useEffect(() => {
    supabase.from("products").select("id, title, price, images, menu_section, prep_minutes, description, stock").eq("seller_id", ownerId).eq("is_active", true).is("deleted_at", null)
      .order("menu_section").order("title").limit(300).then(({ data }) => setItems((data ?? []) as MenuItem[]));
  }, [ownerId]);
  const groups = useMemo(() => {
    const m = new Map<string, MenuItem[]>();
    for (const it of items ?? []) { const k = it.menu_section || "Carte"; m.set(k, [...(m.get(k) ?? []), it]); }
    return [...m.entries()];
  }, [items]);
  if (!items?.length) return null;
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-xl font-display font-bold">Le menu</h2>
      <div className="space-y-6">
        {groups.map(([g, list]) => (
          <div key={g}>
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-primary">{g}</h3>
            <div className="grid gap-2 md:grid-cols-2">
              {list.map((it) => (
                <Link key={it.id} to={`/product/${it.id}`} className="flex gap-3 rounded-xl border bg-card p-2 hover:border-primary/50">
                  {it.images?.[0] && <img src={it.images[0]} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-lg object-cover" />}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium truncate">{it.title}</p>
                    {it.description && <p className="text-xs text-muted-foreground line-clamp-1">{it.description}</p>}
                    <div className="mt-1 flex items-center gap-2 text-sm">
                      <span className="font-semibold text-primary">{fcfa(it.price)}</span>
                      {it.prep_minutes ? <span className="flex items-center gap-1 text-xs text-muted-foreground"><Timer className="h-3 w-3" />{it.prep_minutes} min</span> : null}
                      {(it.stock ?? 0) <= 0 && <Badge variant="secondary">Épuisé</Badge>}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

type Listing = { id: string; title: string; price: number | null; images: string[] | null; kind: string; capacity: number | null; units: number; attrs: Record<string, unknown> };

/** Hotel rooms or real-estate listings of the business. */
export function ServiceListings({ ownerId, kind }: { ownerId: string; kind: "room" | "property" }) {
  const [items, setItems] = useState<Listing[]>([]);
  useEffect(() => {
    supabase.from("services").select("id, title, price, images, kind, capacity, units, attrs").eq("provider_id", ownerId).eq("is_active", true).eq("kind", kind).limit(100)
      .then(({ data }) => setItems((data ?? []) as Listing[]));
  }, [ownerId, kind]);
  if (!items.length) return null;
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-xl font-display font-bold">{kind === "room" ? "Nos chambres" : "Nos annonces"}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((it) => {
          const a = it.attrs as { transaction?: string; rooms?: number; surface?: number; district?: string };
          return (
            <Link key={it.id} to={`/service/${it.id}`} className="overflow-hidden rounded-2xl border bg-card hover:border-primary/50">
              <div className="aspect-[4/3] bg-muted">{it.images?.[0] ? <img src={it.images[0]} alt="" loading="lazy" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center">{kind === "room" ? <BedDouble className="h-8 w-8 text-muted-foreground" /> : <Home className="h-8 w-8 text-muted-foreground" />}</div>}</div>
              <div className="p-3">
                <p className="font-medium">{it.title}</p>
                <p className="text-sm text-muted-foreground">
                  {kind === "room" ? `${it.capacity ?? 2} pers. max` : [a.transaction === "vente" ? "Vente" : "Location", a.rooms ? `${a.rooms} pièces` : null, a.surface ? `${a.surface} m²` : null, a.district].filter(Boolean).join(" · ")}
                </p>
                {it.price != null && <p className="mt-1 font-semibold text-primary">{fcfa(it.price)}{kind === "room" ? " / nuit" : a.transaction === "vente" ? "" : " / mois"}</p>}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

/** "Follow my ticket" box for dry cleaners, car washes and workshops. */
export function TicketLookup() {
  const [code, setCode] = useState("");
  const navigate = useNavigate();
  return (
    <section className="mt-6 rounded-2xl border bg-card p-4">
      <h2 className="flex items-center gap-2 font-semibold"><Ticket className="h-5 w-5 text-primary" />Suivre mon dépôt</h2>
      <p className="text-sm text-muted-foreground">Entrez le code à 6 caractères de votre ticket.</p>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim().length === 6) navigate(`/ticket/${code.trim().toUpperCase()}`); }}>
        <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} placeholder="Ex. : K7M2QX" className="max-w-[160px] font-mono uppercase" aria-label="Code du ticket" />
        <Button type="submit" disabled={code.trim().length !== 6}>Suivre</Button>
      </form>
    </section>
  );
}
