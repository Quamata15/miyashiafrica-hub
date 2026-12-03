// Notifications from CinetPay and Flutterwave (?provider=...), and re-checks from the app
// ({ payment_id } with the customer's session). Whatever the source, the status, amount and
// currency are read back from the provider's API before anything is credited.
import { createClient } from "npm:@supabase/supabase-js@2";
import { cinetpayTokenOk, flutterwaveHashOk, verifyPayment, type Provider } from "../_shared/providers.ts";
import { serve } from "../_shared/http.ts";

const cors = { "Access-Control-Allow-Origin": "https://miyashiafrica-hub.vercel.app", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method === "GET") return json({ ok: true });   // CinetPay pings the notify URL
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const url = new URL(req.url);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const raw = await req.text();
  let paymentId: string | null = null;

  const source = url.searchParams.get("provider");
  if (source === "cinetpay") {
    const form = new URLSearchParams(raw);
    if (!(await cinetpayTokenOk(req, form))) return json({ error: "invalid signature" }, 401);
    let id = form.get("cpm_trans_id");
    if (!id) { try { id = JSON.parse(raw)?.cpm_trans_id ?? null; } catch { /* not JSON */ } }
    paymentId = id;
  } else if (source === "flutterwave") {
    if (!flutterwaveHashOk(req)) return json({ error: "invalid signature" }, 401);
    try { paymentId = JSON.parse(raw)?.data?.tx_ref ?? null; } catch { return json({ ok: true }); }
  } else {
    // Re-check from the app: only the payer may ask.
    let body: { payment_id?: string } = {};
    try { body = JSON.parse(raw); } catch { return json({ error: "Requête invalide" }, 400); }
    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: "Connexion requise" }, 401);
    const { data } = await admin.from("provider_payments").select("user_id").eq("id", body.payment_id ?? "").maybeSingle();
    if (!data || data.user_id !== user.id) return json({ error: "introuvable" }, 404);
    paymentId = body.payment_id!;
  }
  if (!paymentId || !UUID.test(paymentId)) return json({ ok: true, ignored: true });

  const { data: p } = await admin.from("provider_payments").select("id, provider, status, credited_at, checkout_id, return_path").eq("id", paymentId).maybeSingle();
  if (!p) return json({ ok: true, ignored: true });
  if (p.credited_at) return json({ ok: true, status: "approved", checkout_id: p.checkout_id, return_path: p.return_path });
  try {
    const v = await verifyPayment(p.provider as Provider, p.id);
    if (v.status === "pending") return json({ ok: true, status: "pending" });
    const { data, error } = await admin.rpc("credit_from_provider", { p_id: p.id, p_status: v.status, p_paid_amount: v.amount, p_paid_currency: v.currency, p_external: v.external ?? null });
    if (error) throw error;
    return json({ ok: true, status: v.status, result: data, checkout_id: p.checkout_id, return_path: p.return_path });
  } catch (e) {
    console.error("pay-webhook", p.provider, p.id, e instanceof Error ? e.message : "error");
    return json({ error: "processing failed" }, 500);
  }
});
