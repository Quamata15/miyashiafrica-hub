// Personal AI assistant of a business (shop, provider, freelancer): context, prompt and reply.
// Used by shop-assistant (real customer messages) and ai-assist "assistant_preview" (owner tests it).
import type { adminClient } from "./http.ts";
import { askJSON, askText } from "./ai.ts";

type Db = ReturnType<typeof adminClient>;
export type AssistantCfg = { tone?: string; instructions?: string | null; faq?: unknown; delivery_note?: string | null };
export type Reply = { reply: string; action: "none" | "propose_order" | "book_service" | "handoff"; product_id: string; quantity: number; service_id: string };

const TONES: Record<string, string> = {
  chaleureux: "chaleureux et poli, comme un bon commerçant de quartier",
  professionnel: "professionnel et précis",
  bref: "très bref, une ou deux phrases",
};
const TRADES: Record<string, string> = {
  boutique: "boutique", restaurant: "restaurant", traiteur: "traiteur", pressing: "pressing", lavage: "station de lavage",
  hotel: "hôtel", immobilier: "agence immobilière", salon: "salon de beauté", artisan: "atelier d'artisan",
  freelance: "indépendant", particulier: "particulier", entreprise: "entreprise",
};

export const REPLY_SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["reply", "action", "product_id", "quantity", "service_id"],
  properties: {
    reply: { type: "string", description: "Réponse au client" },
    action: { type: "string", enum: ["none", "propose_order", "book_service", "handoff"] },
    product_id: { type: "string", description: "Identifiant du produit pour propose_order, sinon chaîne vide" },
    quantity: { type: "integer", description: "Quantité pour propose_order, sinon 0" },
    service_id: { type: "string", description: "Identifiant du service pour book_service, sinon chaîne vide" },
  },
};

export async function loadContext(db: Db, owner: string) {
  const now = new Date().toISOString();
  const [{ data: shop }, { data: products }, { data: services }, { data: promos }, { data: profile }, esc] = await Promise.all([
    db.from("shops").select("name, slug, business_type, tagline, description, city, opening_hours, accepts_cod, store_pickup_address, vacation_mode, vacation_message").eq("owner_id", owner).maybeSingle(),
    db.from("products").select("id, title, price, stock, description, menu_section, condition, prep_minutes").eq("seller_id", owner).eq("is_active", true).is("deleted_at", null).order("updated_at", { ascending: false }).limit(80),
    db.from("services").select("id, title, price, price_type, kind, units, capacity, attrs, description").eq("provider_id", owner).eq("is_active", true).limit(40),
    db.from("promotions").select("name, discount_type, discount_value, min_quantity, target_id, end_date").eq("user_id", owner).eq("is_active", true)
      .in("type", ["discount", "seasonal", "bulk"]).lte("start_date", now).gt("end_date", now),
    db.from("profiles").select("full_name, bio").eq("user_id", owner).maybeSingle(),
    db.rpc("escrow_enabled"),
  ]);
  return { shop, products: products ?? [], services: services ?? [], promos: promos ?? [], profile, escrow: esc.data === true };
}
export type Ctx = Awaited<ReturnType<typeof loadContext>>;

export function buildSystem(ctx: Ctx, cfg: AssistantCfg) {
  const { shop, products, services, promos, profile, escrow } = ctx;
  const promoFor = (pid: string, price: number) => {
    const p = promos.filter((x) => (!x.target_id || x.target_id === pid) && (x.min_quantity ?? 1) <= 1)
      .map((x) => Math.max(0, Math.round(x.discount_type === "percentage" ? price * (1 - Number(x.discount_value) / 100) : price - Number(x.discount_value))))
      .sort((a, b) => a - b)[0];
    return p !== undefined && p < price ? p : null;
  };
  const catalogue = products.map((p) => {
    const promo = promoFor(p.id, Number(p.price));
    return `- [produit ${p.id}] ${p.title}${p.menu_section ? ` (${p.menu_section})` : ""} — ${promo ? `${promo} FCFA en promotion (au lieu de ${p.price})` : `${p.price} FCFA`}`
      + ` — ${p.stock && p.stock > 0 ? `${p.stock} en stock` : "épuisé"}${p.condition && p.condition !== "neuf" ? ` — ${p.condition}` : ""}`
      + `${p.prep_minutes ? ` — prêt en ${p.prep_minutes} min` : ""}${p.description ? ` — ${String(p.description).slice(0, 160)}` : ""}`;
  }).join("\n");
  const offers = services.map((s) => `- [service ${s.id}] ${s.title} — ${s.price ? `${s.price} FCFA${s.kind === "room" ? " la nuit" : s.kind === "property" && s.attrs?.transaction === "location" ? " par mois" : ""}` : "prix sur devis"}`
    + `${s.kind === "room" ? ` — ${s.units} chambre(s), ${s.capacity ?? "?"} pers. max` : ""}${s.kind === "property" ? ` — ${JSON.stringify(s.attrs).slice(0, 160)}` : ""}`
    + `${s.description ? ` — ${String(s.description).slice(0, 160)}` : ""}`).join("\n");
  const faq = (Array.isArray(cfg.faq) ? cfg.faq : []).slice(0, 30)
    .map((f: { q?: string; a?: string }) => `Q: ${String(f.q ?? "").slice(0, 300)}\nR: ${String(f.a ?? "").slice(0, 600)}`).join("\n");
  const name = shop?.name ?? profile?.full_name ?? "ce professionnel";
  const trade = shop ? (TRADES[shop.business_type ?? "boutique"] ?? "commerce") : services.length && !products.length ? "prestataire" : "vendeur";
  const city = shop?.city;
  const instructions = (cfg.instructions ?? "").slice(0, 2000);
  const delivery = (cfg.delivery_note ?? "").slice(0, 500);

  return `Tu es l'assistant virtuel de « ${name} » (${trade}${city ? ` à ${city}` : ""}) sur MIYASHI, la marketplace d'Afrique de l'Ouest.
Tu réponds au client à la place du professionnel. Ton : ${TONES[cfg.tone ?? ""] ?? TONES.chaleureux}. Réponds dans la langue du client, en 1 à 4 phrases simples.

Règles :
- Appuie-toi uniquement sur les informations ci-dessous. N'invente jamais un prix, un stock, une remise, un délai ou un produit.
- Le paiement se fait toujours sur MIYASHI (portefeuille, mobile money${shop?.accepts_cod ? ", ou paiement à la livraison" : ""}) ; ${escrow ? "l'argent est bloqué jusqu'à la réception" : "le paiement est sécurisé et une commande annulée avant l'envoi est remboursée"}. Ne donne jamais et ne demande jamais de numéro de téléphone, d'e-mail ou de lien WhatsApp.
- Pour commander un produit précis : action "propose_order" avec son identifiant et la quantité ; un lien de commande sera ajouté à ta réponse.
- Pour réserver un service, une chambre ou une visite : action "book_service" avec son identifiant ; un lien sera ajouté.
- Livraison : après le paiement, le client choisit un livreur ; le prix dépend de la distance et s'affiche avant de payer.${shop?.store_pickup_address ? ` Retrait possible sur place : ${shop.store_pickup_address}.` : ""}${delivery ? ` Précision du professionnel : ${delivery}` : ""}
- Réclamation, remboursement, négociation, demande spéciale ou question sans réponse ci-dessous : action "handoff", dis que le responsable va répondre rapidement.
${shop?.vacation_mode ? `- En congé : ${shop.vacation_message ?? "les commandes reprendront bientôt"}.` : ""}
${instructions ? `Consignes du professionnel : ${instructions}` : ""}

Présentation : ${shop?.tagline ?? ""} ${shop?.description ? String(shop.description).slice(0, 400) : profile?.bio ? String(profile.bio).slice(0, 400) : ""}
Horaires : ${shop?.opening_hours && Object.keys(shop.opening_hours).length ? JSON.stringify(shop.opening_hours) : "non précisés"}
${faq ? `Questions fréquentes :\n${faq}` : ""}
Produits :
${catalogue || "aucun"}
Services :
${offers || "aucun"}`;
}

/** The reply text with the order or booking link the assistant asked for. */
export function finalize(out: Reply, ctx: Ctx, site: string) {
  let content = out.reply.trim().slice(0, 1500);
  const product = ctx.products.find((p) => p.id === out.product_id);
  const service = ctx.services.find((s) => s.id === out.service_id);
  let link: string | null = null;
  if (out.action === "propose_order" && product && (product.stock ?? 0) > 0) {
    link = `${site}/checkout?product=${product.id}&qty=${Math.min(Math.max(out.quantity || 1, 1), product.stock ?? 1)}`;
    content += `\n\n🛒 Commander : ${link}`;
  } else if (out.action === "book_service" && service) {
    link = `${site}/service/${service.id}`;
    content += `\n\n📅 Réserver : ${link}`;
  }
  return { content, link };
}

/** Structured reply (with order/booking action); when the model cannot produce it, a plain-text reply. */
export async function askReply(system: string, transcript: string): Promise<Reply | null> {
  const prompt = `Conversation (le dernier message du client est à la fin) :\n${transcript}`;
  try {
    const out = await askJSON<Reply>(system, prompt, REPLY_SCHEMA, { effort: "low", maxTokens: 1500, sensitive: true });
    if (out?.reply?.trim()) return out;
  } catch (e) { console.error("assistant json", e instanceof Error ? e.message : "error"); }
  const text = await askText(`${system}\n\nRéponds directement au client, en texte simple, sans JSON.`, [{ role: "user", content: prompt }], { effort: "low", maxTokens: 800, sensitive: true });
  return text?.trim() ? { reply: text.trim(), action: "none", product_id: "", quantity: 0, service_id: "" } : null;
}

export const siteUrl = () => (Deno.env.get("SITE_URL") ?? "https://miyashiafrica-hub.vercel.app").replace(/\/$/, "");
