// Delivers the verification code of phone accounts (sign-up, code sign-in, phone change).
// Flow: Supabase Auth "Send SMS" hook → public.send_sms_hook (database: country check, per-number limit)
//       → this function (internal call) → SMS, or WhatsApp when no SMS provider is set.
//   SMS      : Africa's Talking (AT_USERNAME + AT_API_KEY, optional AT_SENDER)
//              or Twilio (TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM)
//   WhatsApp : WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID + WHATSAPP_TEMPLATE (approved template, one {{1}} body variable)
// The message carries the code and a one-tap link to /verifier.
// GET (public): which channels can deliver, so the sign-up page only offers the phone option when it works.
import { isInternal, json, serve } from "../_shared/http.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
const hasAT = () => !!(env("AT_USERNAME") && env("AT_API_KEY"));
const hasTwilio = () => !!(env("TWILIO_ACCOUNT_SID") && env("TWILIO_AUTH_TOKEN") && env("TWILIO_FROM"));
const hasWhatsApp = () => !!(env("WHATSAPP_TOKEN") && env("WHATSAPP_PHONE_NUMBER_ID") && env("WHATSAPP_TEMPLATE"));

async function sendSms(to: string, text: string): Promise<boolean> {
  if (hasAT()) {
    const body = new URLSearchParams({ username: env("AT_USERNAME"), to, message: text });
    if (env("AT_SENDER")) body.set("from", env("AT_SENDER"));
    const r = await fetch("https://api.africastalking.com/version1/messaging", {
      method: "POST", headers: { apiKey: env("AT_API_KEY"), Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" }, body,
    });
    if (!r.ok) console.error("auth-message sms", `HTTP ${r.status}`);
    return r.ok;
  }
  const sid = env("TWILIO_ACCOUNT_SID");
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST", headers: { Authorization: "Basic " + btoa(`${sid}:${env("TWILIO_AUTH_TOKEN")}`), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: to, From: env("TWILIO_FROM"), Body: text }),
  });
  if (!r.ok) console.error("auth-message sms", `HTTP ${r.status}`);
  return r.ok;
}

async function sendWhatsApp(to: string, text: string): Promise<boolean> {
  const r = await fetch(`https://graph.facebook.com/v21.0/${env("WHATSAPP_PHONE_NUMBER_ID")}/messages`, {
    method: "POST", headers: { Authorization: `Bearer ${env("WHATSAPP_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: to.replace(/\D/g, ""), type: "template",
      template: { name: env("WHATSAPP_TEMPLATE"), language: { code: "fr" }, components: [{ type: "body", parameters: [{ type: "text", text }] }] } }),
  });
  if (!r.ok) console.error("auth-message whatsapp", `HTTP ${r.status}`);
  return r.ok;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204 });
  if (req.method === "GET") {
    return new Response(JSON.stringify({ sms: hasAT() || hasTwilio(), whatsapp: hasWhatsApp() }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300" },
    });
  }
  if (!(await isInternal(req))) return json({ error: "Unauthorized" }, 401);
  const { phone, otp } = await req.json().catch(() => ({}));
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15 || !/^\d{4,8}$/.test(String(otp ?? ""))) return json({ error: "bad request" }, 400);

  const site = (env("SITE_URL") || "https://miyashiafrica-hub.vercel.app").replace(/\/$/, "");
  const text = `MIYASHI : votre code est ${otp}. Ou confirmez en un clic : ${site}/verifier?p=${digits}&c=${otp}`;
  const to = `+${digits}`;
  let sent = false, channel = "none";
  if (hasAT() || hasTwilio()) { channel = "sms"; sent = await sendSms(to, text); }
  if (!sent && hasWhatsApp()) { channel = "whatsapp"; sent = await sendWhatsApp(to, text); }
  if (channel === "none") console.error("auth-message: no SMS or WhatsApp provider configured");
  return json({ sent, channel }, sent ? 200 : 502);
});
