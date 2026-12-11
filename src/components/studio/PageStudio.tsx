// Page studio: the owner designs their public page and sees it change live, on a phone or a computer.
// Theme drawn from African fabrics, header style, font, layout, slogan, scrolling announcement, story,
// section order and visibility, featured dishes or properties. Ready-made styles to start in one tap.
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Check, ExternalLink, Eye, EyeOff, Loader2, Monitor, RotateCcw, Shuffle, Smartphone, Sparkles, TriangleAlert, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { FONTS, HEROES, LIMITS, PRESETS, THEMES, THEME_KEYS, fontClass, hasContact, sectionOrder, themeVars, type FontKey, type HeroKey, type PageCfg, type ThemeKey } from "@/lib/pageThemes";
import { AnnouncementBand, PageHero } from "./PageHero";

export type StudioOption = { key: string; label: string; hint?: string };
export type FeaturedOption = { id: string; label: string; photo?: string | null; meta?: string };

type Props = {
  kind: "food" | "re";
  initial: PageCfg | null | undefined;
  title: string; subtitle?: string; logo?: string | null; cover?: string | null;
  layouts: StudioOption[]; sections: StudioOption[];
  featured: { label: string; options: FeaturedOption[] };
  publicHref?: string | null;
  onSave: (cfg: PageCfg) => Promise<boolean>;
};

const clean = (c: PageCfg): PageCfg => JSON.parse(JSON.stringify(c));
const same = (a: PageCfg, b: PageCfg) => JSON.stringify(a) === JSON.stringify(b);

export default function PageStudio({ kind, initial, title, subtitle, logo, cover, layouts, sections, featured, publicHref, onSave }: Props) {
  const defaults = useMemo(() => sections.map((s) => s.key), [sections]);
  const start = useMemo<PageCfg>(() => ({ theme: "miyashi", hero: cover ? "cover" : "minimal", font: "moderne", layout: layouts[0]?.key, ...(initial ?? {}),
    sections: sectionOrder({ sections: initial?.sections }, defaults), hidden: initial?.hidden ?? [], featured: initial?.featured ?? [] }), [initial, defaults, layouts, cover]);
  const [cfg, setCfg] = useState<PageCfg>(start);
  const [saved, setSaved] = useState<PageCfg>(start);
  const [busy, setBusy] = useState(false);
  const [device, setDevice] = useState<"phone" | "desktop">("phone");
  useEffect(() => { setCfg(start); setSaved(start); }, [start]);

  const set = (patch: Partial<PageCfg>) => setCfg((c) => ({ ...c, ...patch }));
  const dirty = !same(cfg, saved);
  const contactIn = (["tagline", "announcement", "story"] as const).filter((k) => cfg[k] && hasContact(cfg[k]!));
  const order = cfg.sections ?? defaults;
  const hidden = cfg.hidden ?? [];
  const move = (i: number, d: -1 | 1) => { const o = [...order]; const j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; set({ sections: o }); };
  const toggleHidden = (k: string) => set({ hidden: hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k] });
  const toggleFeatured = (id: string) => {
    const f = cfg.featured ?? [];
    if (f.includes(id)) set({ featured: f.filter((x) => x !== id) });
    else if (f.length >= 6) toast.info("6 au maximum : retirez-en un d'abord");
    else set({ featured: [...f, id] });
  };
  const surprise = () => { const others = THEME_KEYS.filter((t) => t !== cfg.theme); set({ theme: others[Math.floor(Math.random() * others.length)] }); };
  const save = async () => {
    if (contactIn.length) { toast.error("Retirez les numéros, e-mails ou liens : vos clients vous écrivent dans l'application"); return; }
    setBusy(true);
    const payload = clean({ ...cfg, tagline: cfg.tagline?.trim(), announcement: cfg.announcement?.trim(), story: cfg.story?.trim() });
    const ok = await onSave(payload);
    setBusy(false);
    if (ok) setSaved(payload);
  };

  const label = (k: string) => sections.find((s) => s.key === k)?.label ?? k;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="min-w-0 space-y-4">
        <Block title="Styles prêts à l'emploi" icon={Wand2}>
          <div className="flex flex-wrap gap-2">
            {PRESETS[kind].map((p) => (
              <button key={p.label} onClick={() => set(p.cfg)} className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm hover:border-primary">
                <span className="flex -space-x-1">{THEMES[p.cfg.theme as ThemeKey].swatch.map((c) => <span key={c} className="h-4 w-4 rounded-full border border-white" style={{ background: c }} />)}</span>{p.label}
              </button>
            ))}
            <Button size="sm" variant="ghost" onClick={surprise}><Shuffle className="mr-1 h-4 w-4" />Surprenez-moi</Button>
          </div>
        </Block>

        <Block title="Thème" icon={Sparkles}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Thème de la page">
            {THEME_KEYS.map((k) => {
              const t = THEMES[k];
              const on = cfg.theme === k;
              return (
                <button key={k} role="radio" aria-checked={on} onClick={() => set({ theme: k })} title={t.story}
                  className={cn("overflow-hidden rounded-2xl border-2 text-left transition", on ? "border-primary ring-2 ring-primary/30" : "border-transparent hover:border-foreground/20")}>
                  <span className="relative block h-12" style={{ backgroundImage: t.pattern, backgroundSize: t.size }}>{on && <Check className="absolute right-1.5 top-1.5 h-4 w-4 rounded-full bg-white p-0.5 text-black" />}</span>
                  <span className="block bg-card px-2 py-1 text-xs font-semibold">{t.label}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{THEMES[(cfg.theme as ThemeKey) ?? "miyashi"].story}</p>
        </Block>

        <Block title="En-tête, police et mise en page">
          <div className="grid gap-3 sm:grid-cols-3">
            <Choice label="En-tête" value={cfg.hero} options={Object.entries(HEROES).map(([key, v]) => ({ key, label: v.label, hint: v.hint }))} onChange={(v) => set({ hero: v as HeroKey })} />
            <Choice label="Police des titres" value={cfg.font} options={Object.entries(FONTS).map(([key, v]) => ({ key, label: v.label }))} onChange={(v) => set({ font: v as FontKey })} />
            <Choice label={kind === "food" ? "Présentation de la carte" : "Présentation des biens"} value={cfg.layout} options={layouts} onChange={(v) => set({ layout: v })} />
          </div>
        </Block>

        <Block title="Vos mots">
          <div className="space-y-3">
            <TextField id="pg-tagline" label="Slogan" max={LIMITS.tagline} value={cfg.tagline ?? ""} onChange={(v) => set({ tagline: v })}
              placeholder={kind === "food" ? "Le vrai goût de la maison, depuis 1998" : "Votre toit, en toute confiance"} />
            <TextField id="pg-ann" label="Annonce défilante" max={LIMITS.announcement} value={cfg.announcement ?? ""} onChange={(v) => set({ announcement: v })}
              placeholder={kind === "food" ? "Vendredi : poisson braisé à 2 500 F · Livraison offerte dès 10 000 F" : "Nouveaux appartements meublés à Cocody · Visites vidéo tous les jours"} />
            <TextField id="pg-story" label="Votre histoire" max={LIMITS.story} multiline value={cfg.story ?? ""} onChange={(v) => set({ story: v })}
              placeholder={kind === "food" ? "Tantie Ama a ouvert son maquis en 1998 avec trois tables et une marmite…" : "Agence familiale depuis 2010, nous gérons plus de 120 logements à Lomé…"} />
            {contactIn.length > 0 && <p className="flex items-start gap-2 rounded-xl bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-300"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              Numéro, e-mail ou lien repéré. Ils sont refusés : les clients vous écrivent et paient dans l'application, c'est ce qui vous protège des impayés.</p>}
          </div>
        </Block>

        <Block title="Sections de la page" hint="Changez l'ordre avec les flèches, masquez ce que vous ne voulez pas montrer.">
          <ol className="space-y-1.5">
            {order.map((k, i) => {
              const off = hidden.includes(k);
              return (
                <li key={k} className={cn("flex items-center gap-2 rounded-xl border px-3 py-2 text-sm", off && "opacity-50")}>
                  <span className="w-5 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                  <span className="flex-1 font-medium">{label(k)}</span>
                  <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Monter ${label(k)}`}><ArrowUp className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => move(i, 1)} disabled={i === order.length - 1} aria-label={`Descendre ${label(k)}`}><ArrowDown className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => toggleHidden(k)} aria-pressed={!off} aria-label={off ? `Afficher ${label(k)}` : `Masquer ${label(k)}`}>{off ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Button>
                </li>
              );
            })}
          </ol>
        </Block>

        <Block title={featured.label} hint={`Jusqu'à 6, dans l'ordre où vous les touchez. ${(cfg.featured ?? []).length}/6 choisis.`}>
          {featured.options.length === 0 ? <p className="text-sm text-muted-foreground">{kind === "food" ? "Ajoutez d'abord des plats à votre carte." : "Publiez d'abord des biens au nom de l'agence."}</p> : (
            <div className="flex flex-wrap gap-2">
              {featured.options.map((o) => {
                const idx = (cfg.featured ?? []).indexOf(o.id);
                return (
                  <button key={o.id} onClick={() => toggleFeatured(o.id)} aria-pressed={idx >= 0}
                    className={cn("flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm transition", idx >= 0 ? "border-primary bg-primary/10" : "hover:border-foreground/30")}>
                    {o.photo ? <img src={o.photo} alt="" className="h-7 w-7 rounded-full object-cover" /> : <span className="h-7 w-7 rounded-full bg-muted" />}
                    <span className="max-w-[12rem] truncate">{o.label}</span>
                    {idx >= 0 && <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">{idx + 1}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </Block>

        <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-2xl border bg-background/95 p-3 shadow-lg backdrop-blur lg:bottom-4">
          <Button onClick={save} disabled={busy || !dirty}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{dirty ? "Enregistrer et publier" : "Page à jour"}</Button>
          {dirty && <Button variant="ghost" onClick={() => setCfg(saved)}><RotateCcw className="mr-1 h-4 w-4" />Annuler les changements</Button>}
          {publicHref && <Button variant="outline" asChild className="ml-auto"><Link to={publicHref} target="_blank"><ExternalLink className="mr-1 h-4 w-4" />Voir la page</Link></Button>}
        </div>
      </div>

      <aside className="lg:sticky lg:top-20 lg:self-start" aria-label="Aperçu en direct">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-semibold">Aperçu en direct</p>
          <div className="flex rounded-full border p-0.5" role="group" aria-label="Taille d'écran">
            <Button size="sm" variant={device === "phone" ? "secondary" : "ghost"} className="h-7 rounded-full px-2" onClick={() => setDevice("phone")} aria-pressed={device === "phone"}><Smartphone className="h-4 w-4" /><span className="sr-only">Téléphone</span></Button>
            <Button size="sm" variant={device === "desktop" ? "secondary" : "ghost"} className="h-7 rounded-full px-2" onClick={() => setDevice("desktop")} aria-pressed={device === "desktop"}><Monitor className="h-4 w-4" /><span className="sr-only">Ordinateur</span></Button>
          </div>
        </div>
        <div className={cn("mx-auto overflow-hidden border-foreground/80 bg-background shadow-2xl transition-all", device === "phone" ? "w-[300px] rounded-[2.2rem] border-[10px]" : "w-full rounded-xl border-[6px]")}>
          <div className={cn("max-h-[560px] space-y-2 overflow-y-auto p-2", fontClass(cfg))} style={themeVars(cfg)}>
            <PageHero compact cfg={cfg} title={title || "Votre page"} subtitle={subtitle} logo={logo} cover={cover} />
            <AnnouncementBand compact text={cfg.announcement} />
            {sectionOrder(cfg, defaults).map((k) => <PreviewSection key={k} k={k} label={label(k)} cfg={cfg} kind={kind} featured={featured.options} wide={device === "desktop"} />)}
          </div>
        </div>
      </aside>
    </div>
  );
}

function Block({ title, hint, icon: Icon, children }: { title: string; hint?: string; icon?: React.ElementType; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border bg-card/80 p-4">
      <h3 className="flex items-center gap-2 font-semibold">{Icon && <Icon className="h-4 w-4 text-primary" />}{title}</h3>
      {hint && <p className="mb-2 text-xs text-muted-foreground">{hint}</p>}
      <div className={hint ? "" : "mt-2"}>{children}</div>
    </section>
  );
}

function Choice({ label, value, options, onChange }: { label: string; value?: string; options: StudioOption[]; onChange: (v: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-1 text-xs font-medium text-muted-foreground">{label}</legend>
      <div className="flex flex-col gap-1">
        {options.map((o) => (
          <label key={o.key} title={o.hint} className={cn("flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-sm", value === o.key ? "border-primary bg-primary/10" : "hover:border-foreground/30")}>
            <input type="radio" className="accent-[hsl(var(--primary))]" checked={value === o.key} onChange={() => onChange(o.key)} />{o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function TextField({ id, label, max, value, onChange, placeholder, multiline }: { id: string; label: string; max: number; value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean }) {
  const warn = hasContact(value);
  const props = { id, value, maxLength: max, placeholder, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value), "aria-invalid": warn || undefined, className: warn ? "border-amber-500" : undefined };
  return (
    <div>
      <div className="flex items-baseline justify-between"><Label htmlFor={id}>{label}</Label><span className={cn("text-[11px] tabular-nums", value.length > max * 0.9 ? "text-amber-600" : "text-muted-foreground")}>{value.length}/{max}</span></div>
      {multiline ? <Textarea rows={4} {...props} /> : <Input {...props} />}
    </div>
  );
}

/** Schematic preview of one section: real featured items and texts, grey bars for the rest. */
function PreviewSection({ k, label, cfg, kind, featured, wide }: { k: string; label: string; cfg: PageCfg; kind: "food" | "re"; featured: FeaturedOption[]; wide: boolean }) {
  const picks = (cfg.featured ?? []).map((id) => featured.find((f) => f.id === id)).filter((x): x is FeaturedOption => !!x);
  const bars = (n: number) => Array.from({ length: n }).map((_, i) => <span key={i} className="block h-2 rounded bg-muted" style={{ width: `${90 - i * 15}%` }} />);
  const layout = cfg.layout;
  const tiles = (n: number) => {
    const sample = (picks.length ? picks : featured).slice(0, n);
    const list = sample.length ? sample : Array.from({ length: n }).map((_, i) => ({ id: String(i), label: "", photo: null } as FeaturedOption));
    if (layout === "compact" || layout === "liste") return <div className="space-y-1">{list.map((t) => <div key={t.id} className="flex items-center gap-1.5 text-[10px]">
      {layout === "liste" && (t.photo ? <img src={t.photo} alt="" className="h-6 w-6 rounded object-cover" /> : <span className="h-6 w-6 rounded bg-muted" />)}
      <span className="flex-1 truncate">{t.label || "…"}</span><span className="flex-1 border-b border-dotted border-muted-foreground/40" /><span className="font-semibold text-primary">{t.meta ?? "—"}</span></div>)}</div>;
    const cols = layout === "vitrine" ? "grid-cols-2" : wide ? "grid-cols-3" : "grid-cols-2";
    return <div className={cn("grid gap-1.5", cols)}>{list.map((t, i) => <div key={t.id} className={cn("overflow-hidden rounded-lg border", layout === "vitrine" && i === 0 && "col-span-2")}>
      {t.photo ? <img src={t.photo} alt="" className={cn("w-full object-cover", layout === "vitrine" && i === 0 ? "h-20" : "h-12")} /> : <span className="block h-12 bg-muted" />}
      <p className="truncate px-1 py-0.5 text-[10px]">{t.label || "…"}</p></div>)}</div>;
  };
  let body: React.ReactNode;
  if (k === "story") body = cfg.story ? <p className="line-clamp-4 whitespace-pre-line text-[10px]">{cfg.story}</p> : <div className="space-y-1">{bars(3)}</div>;
  else if (k === "signature" || k === "featured") body = picks.length ? <div className="grid grid-cols-3 gap-1">{picks.map((p) => <div key={p.id} className="text-center">
      {p.photo ? <img src={p.photo} alt="" className="mx-auto h-12 w-full rounded-lg object-cover ring-2 ring-primary" /> : <span className="block h-12 rounded-lg bg-primary/20" />}
      <p className="truncate text-[9px]">{p.label}</p></div>)}</div> : <p className="text-[10px] text-muted-foreground">Choisissez vos {kind === "food" ? "plats signature" : "biens vedettes"}.</p>;
  else if (k === "menu" || k === "listings") body = tiles(wide ? 6 : 4);
  else body = <div className="space-y-1">{bars(2)}</div>;
  return (
    <div className="rounded-xl border p-2">
      <p className="mb-1 font-display text-xs font-bold text-primary">{label}</p>
      {body}
    </div>
  );
}
