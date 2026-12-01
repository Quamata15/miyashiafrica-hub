// OpenWA (github.com/rmyndharis/OpenWA, MIT): self-hosted WhatsApp gateway.
// Secrets: OPENWA_URL (e.g. https://wa.example.com), OPENWA_API_KEY, OPENWA_SESSION (session id),
// OPENWA_WEBHOOK_SECRET (HMAC secret of the webhook that points to whatsapp-webhook?provider=openwa).
// Unofficial client: use a dedicated number, keep volumes low (OpenWA's own ban-risk guidance).
export const openwaConfigured = () => !!(Deno.env.get("OPENWA_URL") && Deno.env.get("OPENWA_API_KEY") && Deno.env.get("OPENWA_SESSION"));

/** Sends a text to a phone number (digits only, with country code). True when OpenWA accepted it. */
export async function openwaSend(phoneDigits: string, text: string): Promise<{ ok: boolean; detail?: string }> {
  const base = Deno.env.get("OPENWA_URL")!.replace(/\/$/, "");
  const res = await fetch(`${base}/api/sessions/${encodeURIComponent(Deno.env.get("OPENWA_SESSION")!)}/messages/send-text`, {
    method: "POST",
    headers: { "X-API-Key": Deno.env.get("OPENWA_API_KEY")!, "Content-Type": "application/json" },
    body: JSON.stringify({ chatId: `${phoneDigits}@c.us`, text: text.slice(0, 4000) }),
  }).catch((e) => ({ ok: false, text: async () => String(e) }) as unknown as Response);
  return res.ok ? { ok: true } : { ok: false, detail: (await res.text()).slice(0, 300) };
}

/** Checks the X-OpenWA-Signature header (sha256=<hex HMAC of the raw body>). */
export async function openwaVerify(req: Request, raw: string): Promise<boolean> {
  const secret = Deno.env.get("OPENWA_WEBHOOK_SECRET");
  const header = req.headers.get("x-openwa-signature") ?? "";
  if (!secret || !header.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const hex = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)))).map((b) => b.toString(16).padStart(2, "0")).join("");
  const given = header.slice(7);
  if (given.length !== hex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}
