// Page design shared by restaurant pages and real-estate agency pages: themes drawn from West African
// fabrics and landscapes, header styles, fonts, section order. Saved as JSON by food_save_page / re_save_page;
// the server checks every value again (same lists, same limits, no contact details).
import type { CSSProperties } from "react";

export type PageCfg = {
  theme?: ThemeKey; layout?: string; hero?: HeroKey; font?: FontKey;
  tagline?: string; announcement?: string; story?: string;
  sections?: string[]; hidden?: string[]; featured?: string[];
};

export type ThemeKey = "miyashi" | "kente" | "indigo" | "bogolan" | "savane" | "hibiscus" | "nuit" | "lagune";
export type HeroKey = "cover" | "split" | "minimal";
export type FontKey = "moderne" | "classique" | "arrondi";

type Theme = {
  label: string; story: string;
  /** HSL triplets that replace the site's tokens inside the page. */
  primary?: string; primaryFg?: string; accent?: string;
  /** Background of the header band: base colour plus a fabric-like pattern. */
  pattern: string; size?: string; ink: "light" | "dark";
  swatch: [string, string, string];
};

export const THEMES: Record<ThemeKey, Theme> = {
  miyashi: { label: "MIYASHI", story: "Or solaire et émeraude, les couleurs du marché.", ink: "dark",
    pattern: "linear-gradient(135deg, hsl(38 100% 50%) 0%, hsl(30 95% 48%) 45%, hsl(160 84% 30%) 100%)", swatch: ["#E09F00", "#E07B00", "#0D8A5F"] },
  kente: { label: "Kente", story: "Bandes d'or, de vert et de rouge tissées à la main.", primary: "45 95% 42%", primaryFg: "0 0% 8%", accent: "145 80% 28%", ink: "light",
    pattern: "repeating-linear-gradient(90deg, #E8B10A 0 18px, #0B7A43 18px 28px, #C8102E 28px 36px, #141414 36px 40px, #E8B10A 40px 52px, #141414 52px 56px), linear-gradient(#000, #000)",
    swatch: ["#E8B10A", "#0B7A43", "#C8102E"] },
  indigo: { label: "Adire indigo", story: "Le bleu profond des teintures yoruba, ponctué de blanc.", primary: "224 70% 48%", primaryFg: "0 0% 100%", accent: "200 80% 38%", ink: "light",
    pattern: "radial-gradient(circle at 25% 25%, rgba(255,255,255,.4) 0 2px, transparent 3px), radial-gradient(circle at 75% 75%, rgba(255,255,255,.22) 0 3px, transparent 4px), linear-gradient(160deg, #1E3A8A, #172554)",
    size: "22px 22px, 22px 22px, auto", swatch: ["#1E3A8A", "#3B5BDB", "#E0E7FF"] },
  bogolan: { label: "Bogolan", story: "Terre du Mali : brun de boue et motifs crème.", primary: "25 45% 36%", primaryFg: "35 60% 95%", accent: "35 55% 48%", ink: "light",
    pattern: "repeating-linear-gradient(45deg, rgba(234,219,200,.28) 0 2px, transparent 2px 14px), repeating-linear-gradient(-45deg, rgba(234,219,200,.2) 0 2px, transparent 2px 14px), linear-gradient(#5B3A22, #3E2716)",
    swatch: ["#5B3A22", "#A8763E", "#EADBC8"] },
  savane: { label: "Savane", story: "Ocre du Sahel et vert des karités au soleil couchant.", primary: "32 90% 44%", primaryFg: "0 0% 8%", accent: "80 45% 30%", ink: "light",
    pattern: "repeating-linear-gradient(0deg, rgba(255,255,255,.12) 0 3px, transparent 3px 18px), linear-gradient(180deg, #E09A1A, #8A5A12 70%, #4D5B1E)",
    swatch: ["#E09A1A", "#8A5A12", "#4D5B1E"] },
  hibiscus: { label: "Bissap", story: "Le rouge profond de la fleur d'hibiscus.", primary: "335 75% 42%", primaryFg: "0 0% 100%", accent: "20 85% 48%", ink: "light",
    pattern: "radial-gradient(circle at 50% 50%, rgba(255,255,255,.16) 0 7px, transparent 8px), linear-gradient(135deg, #9D174D, #6B0F35)",
    size: "30px 30px, auto", swatch: ["#9D174D", "#E0457B", "#F97316"] },
  nuit: { label: "Nuit d'Abidjan", story: "Bleu nuit et or, pour les adresses chic.", primary: "43 80% 50%", primaryFg: "230 40% 8%", accent: "230 45% 35%", ink: "light",
    pattern: "radial-gradient(1.5px 1.5px at 20% 30%, #F5D36B, transparent), radial-gradient(1px 1px at 70% 60%, #fff, transparent), radial-gradient(1px 1px at 40% 80%, #F5D36B, transparent), linear-gradient(160deg, #111833, #070B1C)",
    size: "70px 70px, 70px 70px, 70px 70px, auto", swatch: ["#0B1026", "#F5D36B", "#3B4A8A"] },
  lagune: { label: "Lagune", story: "Le bleu-vert de la lagune et le sable des plages.", primary: "185 80% 30%", primaryFg: "0 0% 100%", accent: "30 70% 50%", ink: "light",
    pattern: "repeating-radial-gradient(circle at 0 100%, rgba(255,255,255,.14) 0 2px, transparent 2px 16px), linear-gradient(160deg, #0E7C86, #0A4F5C)",
    swatch: ["#0E7C86", "#5FB7B9", "#E8C99A"] },
};
export const THEME_KEYS = Object.keys(THEMES) as ThemeKey[];

export const HEROES: Record<HeroKey, { label: string; hint: string }> = {
  cover: { label: "Grande photo", hint: "Votre photo de couverture en plein écran, le nom par-dessus." },
  split: { label: "Photo et motif", hint: "Le motif du thème à gauche, la photo à droite." },
  minimal: { label: "Sobre", hint: "Une bande de motif et votre nom, sans grande image." },
};
export const FONTS: Record<FontKey, { label: string; className: string }> = {
  moderne: { label: "Moderne", className: "" },
  classique: { label: "Classique", className: "pg-classique" },
  arrondi: { label: "Arrondie", className: "pg-arrondi" },
};
export const LIMITS = { tagline: 90, announcement: 140, story: 800 } as const;

const themeOf = (t?: string) => THEMES[(t as ThemeKey) ?? "miyashi"] ?? THEMES.miyashi;

/** CSS variables for the page wrapper: buttons, links and badges take the theme colours. */
export function themeVars(cfg?: PageCfg | null): CSSProperties {
  const t = themeOf(cfg?.theme);
  const v: Record<string, string> = {};
  if (t.primary) { v["--primary"] = t.primary; v["--ring"] = t.primary; }
  if (t.primaryFg) v["--primary-foreground"] = t.primaryFg;
  if (t.accent) v["--accent"] = t.accent;
  return v as CSSProperties;
}
export const patternStyle = (cfg?: PageCfg | null): CSSProperties => {
  const t = themeOf(cfg?.theme);
  return { backgroundImage: t.pattern, backgroundSize: t.size };
};
export const fontClass = (cfg?: PageCfg | null) => FONTS[(cfg?.font as FontKey) ?? "moderne"]?.className ?? "";

/** Visible sections in the chosen order; sections added later to the product come last. */
export function sectionOrder(cfg: PageCfg | null | undefined, defaults: readonly string[]) {
  const chosen = (cfg?.sections ?? []).filter((s) => defaults.includes(s));
  const all = [...chosen, ...defaults.filter((s) => !chosen.includes(s))];
  return all.filter((s) => !(cfg?.hidden ?? []).includes(s));
}

/** Same idea as the server check: no phone number, e-mail or link on the page. */
export function hasContact(text: string) {
  return /(\+?\d[\s.-]?){8,}/.test(text) || /[\w.+-]+@[\w-]+\.[\w.]+/.test(text) || /(https?:\/\/|www\.|\.(com|net|org|tg|bj|ci|sn)\b)/i.test(text)
    || /\b(whats?app|wa\.me|t\.me|telegram)\b/i.test(text);
}

/** Ready-made combinations for a quick start. */
export const PRESETS: Record<"food" | "re", { label: string; cfg: PageCfg }[]> = {
  food: [
    { label: "Maquis festif", cfg: { theme: "kente", hero: "cover", font: "arrondi", layout: "photos" } },
    { label: "Table chic", cfg: { theme: "nuit", hero: "split", font: "classique", layout: "liste" } },
    { label: "Street food", cfg: { theme: "hibiscus", hero: "minimal", font: "moderne", layout: "compact" } },
    { label: "Cuisine de terroir", cfg: { theme: "bogolan", hero: "split", font: "classique", layout: "photos" } },
  ],
  re: [
    { label: "Agence premium", cfg: { theme: "nuit", hero: "split", font: "classique", layout: "vitrine" } },
    { label: "Bord de mer", cfg: { theme: "lagune", hero: "cover", font: "moderne", layout: "grille" } },
    { label: "Terres et terrains", cfg: { theme: "savane", hero: "minimal", font: "moderne", layout: "liste" } },
    { label: "Indigo moderne", cfg: { theme: "indigo", hero: "cover", font: "arrondi", layout: "grille" } },
  ],
};
