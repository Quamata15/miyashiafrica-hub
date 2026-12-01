// MIYASHI on WhatsApp (Cloud API): people write to the MIYASHI number and get products with
// links to order on MIYASHI (payment and escrow stay on the platform), or the status of a
// drop-off ticket. Nothing about the person is stored.
// Two ways in:
//  - Meta Cloud API (official): WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_VERIFY_TOKEN, WHATSAPP_APP_SECRET.
//  - OpenWA (self-hosted, unofficial): webhook on ?provider=openwa, event message.received,
//    signed with OPENWA_WEBHOOK_SECRET; answers go back through OpenWA (see _shared/openwa.ts).
import { adminClient, json, rateLimit } from "../_shared/http.ts";
import { openwaSend, openwaVerify } from "../_shared/openwa.ts";

const SITE = () => (Deno.env.get("SITE_URL") ?? "https://miyashiafrica-hub.vercel.app").replace(/\/$/, "");
const fcfa = (n: number) => `${Math.round(n).toLocaleString("fr-FR")} FCFA`;
const STATUS: Record<string, string> = { received: "reçu", in_progress: "en cours", ready: "prêt à récupérer ✅", delivered: "remis", cancelled: "annulé" };
const HELP = `Bonjour 👋 Je suis l'assistant MIYASHI.
• Écrivez ce que vous cherchez (ex. « riz 25 kg », « pressing Bè », « chambre Lomé »)
• *TICKET* suivi du code pour suivre un dépôt (pressing, réparation…)
Le paiement se fait sur MIYASHI : l'argent est bloqué jusqu'à la réception.`;

async function verifySignature(req: Request, raw: string) {
  const secret = Deno.env.get("WHATSAPP_APP_SECRET");
  const header = req.headers.get("x-hub-signature-256") ?? "";
  if (!secret || !header.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const hex = Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("");
  const given = header.slice(7);
  if (given.length !== hex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

async function hashPhone(phone: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(phone)))).slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function send(to: string, body: string) {
  const token = Deno.env.get("WHATSAPP_TOKEN"), phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  if (!token || !phoneId) return;
  await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: body.slice(0, 4000), preview_url: true } }),
  }).catch((e) => console.error("whatsapp send", e));
}

async function answer(db: ReturnType<typeof adminClient>, text: string): Promise<string> {
  const t = text.trim();
  if (!t || /^(bonjour|bonsoir|salut|hello|menu|aide|help|hi)\b/i.test(t)) return HELP;
  const tk = t.match(/^ticket\s+([A-Za-z0-9]{6})$/i);
  if (tk) {
    const { data } = await db.rpc("track_ticket", { p_code: tk[1] });
    if (!data) return "Ticket introuvable. Vérifiez le code à 6 caractères.";
    return `Ticket ${data.code} — ${data.shop?.name ?? ""}\nStatut : ${STATUS[data.status] ?? data.status}\nTotal : ${fcfa(Number(data.total))}${data.paid ? " (payé)" : ""}\n${SITE()}/ticket/${data.code}`;
  }
  const q = t.slice(0, 80);
  const [{ data: products }, { data: services }] = await Promise.all([
    db.rpc("search_products", { p_query: q, p_per_page: 4 }),
    db.from("services").select("id, title, price, kind").eq("is_active", true).ilike("title", `%${q.replace(/[%_]/g, "")}%`).limit(3),
  ]);
  const lines = [
    ...((products ?? []) as { id: string; title: string; price: number; stock: number }[]).filter((p) => (p.stock ?? 0) > 0).slice(0, 4)
      .map((p) => `🛍️ ${p.title} — ${fcfa(p.price)}\n${SITE()}/product/${p.id}`),
    ...((services ?? []) as { id: string; title: string; price: number | null; kind: string }[])
      .map((s) => `${s.kind === "room" ? "🛏️" : s.kind === "property" ? "🏠" : "🧰"} ${s.title}${s.price ? ` — ${fcfa(s.price)}` : ""}\n${SITE()}/service/${s.id}`),
  ];
  if (!lines.length) return `Je n'ai rien trouvé pour « ${q} ». Essayez un autre mot, ou cherchez ici : ${SITE()}/marketplace?q=${encodeURIComponent(q)}`;
  return `Voici ce que j'ai trouvé pour « ${q} » :\n\n${lines.join("\n\n")}\n\nCommandez et payez sur MIYASHI : vous êtes remboursé si l'article n'est pas conforme.`;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "GET") {
    const ok = url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === Deno.env.get("WHATSAPP_VERIFY_TOKEN");
    return ok ? new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 }) : new Response("Forbidden", { status: 403 });
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const raw = await req.text();
  const db = adminClient();
  if (url.searchParams.get("provider") === "openwa") {
    if (!(await openwaVerify(req, raw))) return json({ error: "Unauthorized" }, 401);
    let ev: any;
    try { ev = JSON.parse(raw); } catch { return json({ ok: true }); }
    const d = ev?.data ?? {};
    const from = String(d.from ?? "");
    // Only direct messages from people (no groups, statuses or our own messages).
    if (ev?.event !== "message.received" || d.fromMe || !from.endsWith("@c.us")) return json({ ok: true });
    const phone = from.split("@")[0];
    if (!/^\d{6,15}$/.test(phone)) return json({ ok: true });
    if (!(await rateLimit(`whatsapp:${await hashPhone(phone)}`, 30, 3600))) return json({ ok: true });
    const reply = typeof d.body === "string" && d.body.trim() ? await answer(db, d.body) : "Je lis seulement les messages écrits pour l'instant. Écrivez ce que vous cherchez 🙂";
    await openwaSend(phone, reply);
    return json({ ok: true });
  }
  if (!(await verifySignature(req, raw))) return json({ error: "Unauthorized" }, 401);
  let body: any;
  try { body = JSON.parse(raw); } catch { return json({ ok: true }); }
  const messages = (body?.entry ?? []).flatMap((e: any) => (e?.changes ?? []).flatMap((c: any) => c?.value?.messages ?? []));
  for (const msg of messages.slice(0, 5)) {
    const from = String(msg?.from ?? "");
    if (!/^\d{6,15}$/.test(from)) continue;
    if (!(await rateLimit(`whatsapp:${await hashPhone(from)}`, 30, 3600))) continue;   // hashed: the number itself is not kept
    const reply = msg.type === "text" ? await answer(db, String(msg.text?.body ?? ""))
      : "Je lis seulement les messages écrits pour l'instant. Écrivez ce que vous cherchez 🙂";
    await send(from, reply);
  }
  return json({ ok: true });   // always 200 so WhatsApp does not retry
});
