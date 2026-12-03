// Platform assistant: public settings (name, welcome, suggestions) and a way to open it from anywhere.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export type PlatformAssistant = { name: string; welcome: string; suggestions: string[]; floating: boolean; enabled: boolean };
export const DEFAULT_ASSISTANT: PlatformAssistant = {
  name: "Assistant MIYASHI",
  welcome: "Bonjour 👋 Je réponds à vos questions sur MIYASHI : commandes, paiements, livraison, colis, litiges.",
  suggestions: ["Où en est ma dernière commande ?", "Comment expédier un colis ?", "Comment marche le paiement à la livraison ?", "Comment ouvrir un litige ?"],
  floating: true, enabled: true,
};

let cache: Promise<PlatformAssistant> | null = null;
export const loadPlatformAssistant = (fresh = false) => {
  if (!cache || fresh) {
    cache = Promise.resolve(supabase.rpc("get_platform_assistant")).then(({ data }) => ({ ...DEFAULT_ASSISTANT, ...((data as Partial<PlatformAssistant> | null) ?? {}) }))
      .catch(() => DEFAULT_ASSISTANT);
  }
  return cache;
};

export function usePlatformAssistant() {
  const [a, setA] = useState<PlatformAssistant | null>(null);
  useEffect(() => { let on = true; loadPlatformAssistant().then((x) => on && setA(x)); return () => { on = false; }; }, []);
  return a;
}

const EVENT = "miyashi:assistant";
/** Opens the floating assistant, optionally with a question already asked. */
export const openAssistant = (question?: string) => window.dispatchEvent(new CustomEvent(EVENT, { detail: { question } }));
export const onOpenAssistant = (fn: (q?: string) => void) => {
  const h = (e: Event) => fn((e as CustomEvent<{ question?: string }>).detail?.question);
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
};

/** Splits a reply into text and links (full URLs and in-app paths such as /expedier). */
export function linkify(text: string): { t: string; href?: string }[] {
  const out: { t: string; href?: string }[] = [];
  const re = /(https?:\/\/[^\s)]+)|(?<![\w/])(\/(?:[a-z0-9-]+)(?:\/[a-z0-9-]+)*)(?![\w/])/gi;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ t: text.slice(last, i) });
    const raw = m[0].replace(/[.,;:!?»]+$/, "");
    const local = raw.replace(/^https?:\/\/(miyashiafrica-hub\.vercel\.app|www\.miyashi\.africa)/, "") || "/";
    // "//other-site" after the domain would leave MIYASHI: such links are shown as plain text.
    out.push(/^\/[/\\]/.test(local) ? { t: raw } : { t: raw, href: local });
    last = i + raw.length;
  }
  if (last < text.length) out.push({ t: text.slice(last) });
  return out;
}
