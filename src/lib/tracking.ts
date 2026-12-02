// Advertising and audience tags: Google (GA4 + Google Ads) and Meta Pixel.
// - The IDs are set by an admin (Admin > Référencement & publicité) and stored in platform_settings.
// - Nothing loads before consent: audience measurement needs the "Mesure d'audience" choice,
//   ads tags (Google Ads, Meta Pixel) need the "Publicité" choice. Google Consent Mode v2 is set
//   to "denied" by default and updated from the user's choice.
// - Events use the standard names both platforms understand (view_item, add_to_cart, purchase…).
import { supabase } from "@/integrations/supabase/client";

export type TrackingIds = { ga4?: string; googleAds?: string; adsPurchaseLabel?: string; adsLeadLabel?: string; metaPixel?: string };
export type ConsentState = { analytics: boolean; advertising: boolean };
type Item = { id: string; name: string; price?: number; quantity?: number; category?: string };

const KEYS = {
  tracking_ga4_id: "ga4",
  tracking_google_ads_id: "googleAds",
  tracking_google_ads_purchase_label: "adsPurchaseLabel",
  tracking_google_ads_lead_label: "adsLeadLabel",
  tracking_meta_pixel_id: "metaPixel",
} as const;

/** Formats accepted for each ID (anything else is ignored, so a typo cannot inject a script). */
export const ID_FORMAT: Record<keyof TrackingIds, RegExp> = {
  ga4: /^G-[A-Z0-9]{4,15}$/,
  googleAds: /^AW-\d{6,14}$/,
  adsPurchaseLabel: /^[A-Za-z0-9_-]{4,40}$/,
  adsLeadLabel: /^[A-Za-z0-9_-]{4,40}$/,
  metaPixel: /^\d{10,20}$/,
};

type W = Window & {
  dataLayer?: unknown[];
  gtag?: (...a: unknown[]) => void;
  fbq?: ((...a: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown };
  _fbq?: unknown;
};
const w = () => window as W;

let ids: TrackingIds = {};
let consent: ConsentState = { analytics: false, advertising: false };
let googleLoaded = false;
let metaLoaded = false;
let ready: Promise<void> | null = null;

const clean = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/^"|"$/g, "").trim();

export function parseTrackingIds(rows: { key: string; value: unknown }[]): TrackingIds {
  const out: TrackingIds = {};
  for (const r of rows) {
    const k = KEYS[r.key as keyof typeof KEYS];
    const v = clean(r.value);
    if (k && v && ID_FORMAT[k].test(v)) out[k] = v;
  }
  return out;
}

function addScript(src: string) {
  if (document.querySelector(`script[src="${src}"]`)) return;
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

function gtag(...args: unknown[]) {
  const win = w();
  win.dataLayer = win.dataLayer || [];
  // gtag.js reads the arguments object itself, not an array.
  // eslint-disable-next-line prefer-rest-params
  win.dataLayer.push(arguments);
  void args;
}

function applyGoogleConsent(update: boolean) {
  const v = {
    analytics_storage: consent.analytics ? "granted" : "denied",
    ad_storage: consent.advertising ? "granted" : "denied",
    ad_user_data: consent.advertising ? "granted" : "denied",
    ad_personalization: consent.advertising ? "granted" : "denied",
  };
  gtag("consent", update ? "update" : "default", update ? v : { ...v, wait_for_update: 500 });
}

function loadGoogle() {
  const first = ids.ga4 || ids.googleAds;
  if (googleLoaded || !first || !(consent.analytics || consent.advertising)) return;
  googleLoaded = true;
  w().gtag = gtag;
  applyGoogleConsent(false);
  gtag("js", new Date());
  if (ids.ga4) gtag("config", ids.ga4, { send_page_view: false, anonymize_ip: true });
  if (ids.googleAds) gtag("config", ids.googleAds, { send_page_view: false });
  addScript(`https://www.googletagmanager.com/gtag/js?id=${first}`);
}

function loadMeta() {
  if (metaLoaded || !ids.metaPixel || !consent.advertising) return;
  metaLoaded = true;
  const win = w();
  // Standard Meta Pixel bootstrap, without inline script (kept compatible with the CSP).
  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue!.push(args);
  } as NonNullable<W["fbq"]>;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];
  win.fbq = fbq;
  win._fbq = fbq;
  addScript("https://connect.facebook.net/en_US/fbevents.js");
  fbq("init", ids.metaPixel);
}

/** Reads the IDs once (public settings). */
export function initTracking(): Promise<void> {
  ready ??= (async () => {
    try {
      const { data } = await supabase.from("platform_settings").select("key, value").in("key", Object.keys(KEYS));
      ids = parseTrackingIds((data ?? []) as { key: string; value: unknown }[]);
    } catch { ids = {}; }
    loadGoogle();
    loadMeta();
  })();
  return ready;
}

/** Called by the cookie banner (and at start-up with the stored choice). */
export function setTrackingConsent(c: ConsentState) {
  consent = c;
  if (googleLoaded) applyGoogleConsent(true);
  if (metaLoaded) w().fbq?.("consent", c.advertising ? "grant" : "revoke");
  void initTracking().then(() => { loadGoogle(); loadMeta(); });
}

const googleOn = () => googleLoaded && !!w().gtag;
const metaOn = () => metaLoaded && consent.advertising && !!w().fbq;
const value = (items: Item[]) => items.reduce((s, i) => s + (i.price ?? 0) * (i.quantity ?? 1), 0);
const gItems = (items: Item[]) => items.map((i) => ({ item_id: i.id, item_name: i.name, price: i.price, quantity: i.quantity ?? 1, item_category: i.category }));
const metaContent = (items: Item[]) => ({ content_ids: items.map((i) => i.id), contents: items.map((i) => ({ id: i.id, quantity: i.quantity ?? 1 })), content_type: "product", value: value(items), currency: "XOF" });

export function trackPageView(path: string) {
  if (googleOn()) gtag("event", "page_view", { page_path: path, page_location: location.origin + path, page_title: document.title });
  if (metaOn()) w().fbq!("track", "PageView");
}

export function trackViewItem(item: Item) {
  if (googleOn()) gtag("event", "view_item", { currency: "XOF", value: item.price ?? 0, items: gItems([item]) });
  if (metaOn()) w().fbq!("track", "ViewContent", { ...metaContent([item]), content_name: item.name });
}

export function trackAddToCart(item: Item) {
  if (googleOn()) gtag("event", "add_to_cart", { currency: "XOF", value: value([item]), items: gItems([item]) });
  if (metaOn()) w().fbq!("track", "AddToCart", metaContent([item]));
}

export function trackBeginCheckout(items: Item[]) {
  if (googleOn()) gtag("event", "begin_checkout", { currency: "XOF", value: value(items), items: gItems(items) });
  if (metaOn()) w().fbq!("track", "InitiateCheckout", { ...metaContent(items), num_items: items.length });
}

/** Sent once per order (remembered in the browser), so a page reload does not count twice. */
export function trackPurchase(orderId: string, total: number, items: Item[] = []) {
  try {
    const k = `miyashi_tracked_${orderId}`;
    if (sessionStorage.getItem(k) || localStorage.getItem(k)) return;
    localStorage.setItem(k, "1");
  } catch { /* still send */ }
  if (googleOn()) {
    gtag("event", "purchase", { transaction_id: orderId, currency: "XOF", value: total, items: gItems(items) });
    if (ids.googleAds && ids.adsPurchaseLabel && consent.advertising)
      gtag("event", "conversion", { send_to: `${ids.googleAds}/${ids.adsPurchaseLabel}`, value: total, currency: "XOF", transaction_id: orderId });
  }
  if (metaOn()) w().fbq!("track", "Purchase", { ...metaContent(items), value: total, currency: "XOF" }, { eventID: orderId });
}

export function trackSearch(term: string) {
  if (!term.trim()) return;
  if (googleOn()) gtag("event", "search", { search_term: term });
  if (metaOn()) w().fbq!("track", "Search", { search_string: term });
}

export function trackSignUp(method = "email") {
  if (googleOn()) {
    gtag("event", "sign_up", { method });
    if (ids.googleAds && ids.adsLeadLabel && consent.advertising) gtag("event", "conversion", { send_to: `${ids.googleAds}/${ids.adsLeadLabel}` });
  }
  if (metaOn()) w().fbq!("track", "CompleteRegistration", { status: true });
}

export function trackLead(kind: string) {
  if (googleOn()) gtag("event", "generate_lead", { lead_type: kind });
  if (metaOn()) w().fbq!("track", "Lead", { content_category: kind });
}
