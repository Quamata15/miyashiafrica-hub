// Shop AI assistant: answers a customer's message on behalf of a business, from its catalogue,
// prices (promotions included), hours and delivery rules. Called by the database when a customer
// writes to an owner whose assistant is on (Business plan or Assistant add-on, monthly quota).
// It proposes an order link or a booking link, and hands over to the owner when needed.
import { adminClient, json, isInternal } from "../_shared/http.ts";
import { aiConfigured, askJSON } from "../_shared/ai.ts";

type Reply = { reply: string; action: "none" | "propose_order" | "book_service" | "handoff"; product_id: string; quantity: number; service_id: string };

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

Deno.serve(async (req) => {
  if (!(await isInternal(req))) return json({ error: "Unauthorized" }, 401);
  const { message_id } = await req.json().catch(() => ({}));
  if (typeof message_id !== "string") return json({ error: "bad request" }, 400);
  if (!aiConfigured()) return json({ skipped: "ai_not_configured" });
  const db = adminClient();

  const { data: m } = await db.from("messages").select("id, conversation_id, sender_id, receiver_id, content, message_type, is_ai, created_at").eq("id", message_id).maybeSingle();
  if (!m || m.is_ai || !m.receiver_id) return json({ skipped: "no_message" });
  const owner = m.receiver_id as string;

  // Only the latest customer message of a burst gets an answer; never while the owner handles it.
  const [{ data: conv }, { data: newer }, { data: cfg }] = await Promise.all([
    db.from("conversations").select("assistant_paused_until").eq("id", m.conversation_id).maybeSingle(),
    db.from("messages").select("id").eq("conversation_id", m.conversation_id).gt("created_at", m.created_at).limit(1),
    db.from("shop_assistants").select("*").eq("owner_id", owner).maybeSingle(),
  ]);
  if (!cfg?.enabled) return json({ skipped: "disabled" });
  if (conv?.assistant_paused_until && new Date(conv.assistant_paused_until) > new Date()) return json({ skipped: "paused" });
  if (newer?.length) return json({ skipped: "newer_message" });

  const now = new Date().toISOString();
  const [{ data: shop }, { data: products }, { data: services }, { data: promos }, { data: history }] = await Promise.all([
    db.from("shops").select("name, slug, business_type, tagline, description, city, opening_hours, accepts_cod, store_pickup_address, vacation_mode, vacation_message").eq("owner_id", owner).maybeSingle(),
    db.from("products").select("id, title, price, stock, description, menu_section, condition, prep_minutes").eq("seller_id", owner).eq("is_active", true).is("deleted_at", null).order("updated_at", { ascending: false }).limit(80),
    db.from("services").select("id, title, price, price_type, kind, units, capacity, attrs, description").eq("provider_id", owner).eq("is_active", true).limit(40),
    db.from("promotions").select("name, discount_type, discount_value, min_quantity, target_id, end_date").eq("user_id", owner).eq("is_active", true)
      .in("type", ["discount", "seasonal", "bulk"]).lte("start_date", now).gt("end_date", now),
    db.from("messages").select("sender_id, content, message_type, is_ai").eq("conversation_id", m.conversation_id).order("created_at", { ascending: false }).limit(14),
  ]);

  // Voice notes are not understood yet: say so without spending the quota on the AI.
  if (m.message_type === "audio") {
    if (!(await db.rpc("take_assistant_reply", { p_owner: owner })).data) return json({ skipped: "quota" });
    await post(db, m, owner, "Merci pour votre message vocal 🙏 Je suis l'assistant de la boutique et je ne peux pas encore les écouter : pouvez-vous l'écrire ? Sinon, le responsable vous répondra dès que possible.");
    return json({ replied: true });
  }

  const { data: allowed } = await db.rpc("take_assistant_reply", { p_owner: owner });
  const escrow = (await db.rpc("escrow_enabled")).data === true;
  if (!allowed) return json({ skipped: "quota" });

  const promoFor = (pid: string, price: number) => {
    const p = (promos ?? []).filter((x) => (!x.target_id || x.target_id === pid) && (x.min_quantity ?? 1) <= 1)
      .map((x) => Math.max(0, Math.round(x.discount_type === "percentage" ? price * (1 - Number(x.discount_value) / 100) : price - Number(x.discount_value))))
      .sort((a, b) => a - b)[0];
    return p !== undefined && p < price ? p : null;
  };
  const catalogue = (products ?? []).map((p) => {
    const promo = promoFor(p.id, Number(p.price));
    return `- [produit ${p.id}] ${p.title}${p.menu_section ? ` (${p.menu_section})` : ""} — ${promo ? `${promo} FCFA en promotion (au lieu de ${p.price})` : `${p.price} FCFA`}`
      + ` — ${p.stock && p.stock > 0 ? `${p.stock} en stock` : "épuisé"}${p.condition && p.condition !== "neuf" ? ` — ${p.condition}` : ""}`
      + `${p.prep_minutes ? ` — prêt en ${p.prep_minutes} min` : ""}${p.description ? ` — ${String(p.description).slice(0, 160)}` : ""}`;
  }).join("\n");
  const offers = (services ?? []).map((s) => `- [service ${s.id}] ${s.title} — ${s.price ? `${s.price} FCFA${s.kind === "room" ? " la nuit" : s.kind === "property" && s.attrs?.transaction === "location" ? " par mois" : ""}` : "prix sur devis"}`
    + `${s.kind === "room" ? ` — ${s.units} chambre(s), ${s.capacity ?? "?"} pers. max` : ""}${s.kind === "property" ? ` — ${JSON.stringify(s.attrs).slice(0, 160)}` : ""}`
    + `${s.description ? ` — ${String(s.description).slice(0, 160)}` : ""}`).join("\n");
  const faq = (Array.isArray(cfg.faq) ? cfg.faq : []).map((f: { q?: string; a?: string }) => `Q: ${f.q}\nR: ${f.a}`).join("\n");
  const transcript = (history ?? []).reverse().map((h) =>
    `${h.sender_id === owner ? (h.is_ai ? "Assistant" : "Commerçant") : "Client"} : ${h.message_type === "text" ? h.content : `[${h.message_type}]`}`).join("\n");

  const system = `Tu es l'assistant virtuel de « ${shop?.name ?? "la boutique"} » (${TRADES[shop?.business_type ?? "boutique"] ?? "commerce"}${shop?.city ? ` à ${shop.city}` : ""}) sur MIYASHI, la marketplace d'Afrique de l'Ouest.
Tu réponds au client à la place du commerçant. Ton : ${TONES[cfg.tone] ?? TONES.chaleureux}. Réponds dans la langue du client, en 1 à 4 phrases simples.

Règles :
- Appuie-toi uniquement sur les informations ci-dessous. N'invente jamais un prix, un stock, une remise, un délai ou un produit.
- Le paiement se fait toujours sur MIYASHI (portefeuille, mobile money${shop?.accepts_cod ? ", ou paiement à la livraison" : ""}) ; ${escrow ? "l'argent est bloqué jusqu'à la réception" : "le paiement est sécurisé et une commande annulée avant l'envoi est remboursée"}. Ne donne jamais et ne demande jamais de numéro de téléphone, d'e-mail ou de lien WhatsApp.
- Pour commander un produit précis : action "propose_order" avec son identifiant et la quantité ; un lien de commande sera ajouté à ta réponse.
- Pour réserver un service, une chambre ou une visite : action "book_service" avec son identifiant ; un lien sera ajouté.
- Livraison : après le paiement, le client choisit un livreur ; le prix dépend de la distance et s'affiche avant de payer.${shop?.store_pickup_address ? ` Retrait possible sur place : ${shop.store_pickup_address}.` : ""}${cfg.delivery_note ? ` Précision du commerçant : ${cfg.delivery_note}` : ""}
- Réclamation, remboursement, négociation, demande spéciale ou question sans réponse ci-dessous : action "handoff", dis que le responsable va répondre rapidement.
${shop?.vacation_mode ? `- La boutique est en congé : ${shop.vacation_message ?? "les commandes reprendront bientôt"}.` : ""}
${cfg.instructions ? `Consignes du commerçant : ${cfg.instructions}` : ""}

Présentation : ${shop?.tagline ?? ""} ${shop?.description ? String(shop.description).slice(0, 400) : ""}
Horaires : ${shop?.opening_hours && Object.keys(shop.opening_hours).length ? JSON.stringify(shop.opening_hours) : "non précisés"}
${faq ? `Questions fréquentes :\n${faq}` : ""}
Produits :
${catalogue || "aucun"}
Services :
${offers || "aucun"}`;

  const schema = {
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
  let out: Reply | null = null;
  try {
    out = await askJSON<Reply>(system, `Conversation (le dernier message du client est à la fin) :\n${transcript}`, schema, { effort: "low", maxTokens: 1500 });
  } catch (e) {
    console.error("shop-assistant", e);
  }
  if (!out?.reply) return json({ skipped: "no_answer" });

  const site = (Deno.env.get("SITE_URL") ?? "https://miyashiafrica-hub.vercel.app").replace(/\/$/, "");
  let content = out.reply.trim().slice(0, 1500);
  const product = (products ?? []).find((p) => p.id === out!.product_id);
  const service = (services ?? []).find((s) => s.id === out!.service_id);
  if (out.action === "propose_order" && product && (product.stock ?? 0) > 0) {
    content += `\n\n🛒 Commander : ${site}/checkout?product=${product.id}&qty=${Math.min(Math.max(out.quantity || 1, 1), product.stock ?? 1)}`;
  } else if (out.action === "book_service" && service) {
    content += `\n\n📅 Réserver : ${site}/service/${service.id}`;
  }
  await post(db, m, owner, content);

  if (out.action === "handoff") {
    await db.from("conversations").update({ assistant_paused_until: new Date(Date.now() + 2 * 3600_000).toISOString() }).eq("id", m.conversation_id);
    await db.from("notifications").insert({ user_id: owner, type: "order", title: "Un client a besoin de vous 🙋",
      message: `L'assistant vous passe la main : « ${String(m.content).slice(0, 120)} »`, data: { conversation_id: m.conversation_id } });
  }
  return json({ replied: true, action: out.action });
});

async function post(db: ReturnType<typeof adminClient>, m: { conversation_id: string; sender_id: string }, owner: string, content: string) {
  await db.from("messages").insert({ conversation_id: m.conversation_id, sender_id: owner, receiver_id: m.sender_id, content, is_ai: true, message_type: "text" });
  await db.from("conversations").update({ last_message_at: new Date().toISOString() }).eq("id", m.conversation_id);
}
