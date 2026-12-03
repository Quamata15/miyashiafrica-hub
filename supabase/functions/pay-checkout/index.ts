// One entry point to pay on MIYASHI: picks the provider for the customer's country
// (payment_routes, first one whose keys are set), creates the payment and returns its URL.
// Body: { checkout_id } to pay an order directly, or { amount } for a wallet top-up
// (refused in compliance mode); optional country (ISO2), phone, provider, return_path.
import { createClient } from "npm:@supabase/supabase-js@2";
import { configured, createPayment, CURRENCY_BY_COUNTRY, type Provider } from "../_shared/providers.ts";
import { serve } from "../_shared/http.ts";

const cors = { "Access-Control-Allow-Origin": "https://miyashiafrica-hub.vercel.app", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const PREFIX: Record<string, string> = { "228": "TG", "229": "BJ", "225": "CI", "221": "SN", "223": "ML", "226": "BF", "227": "NE", "237": "CM", "241": "GA", "233": "GH", "234": "NG" };

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const auth = req.headers.get("Authorization") ?? "";
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Connexion requise" }, 401);
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: allowed } = await admin.rpc("hit_rate_limit", { p_key: `pay:${user.id}`, p_max: 10, p_window: 600 });
  if (allowed === false) return json({ error: "Trop de tentatives de paiement, patientez 10 minutes" }, 429);

  let body: { amount?: number; checkout_id?: string; country?: string; phone?: string; provider?: string; return_path?: string; prefix?: string };
  try { body = await req.json(); } catch { return json({ error: "Requête invalide" }, 400); }

  // Amount: from the server-side checkout, or a top-up (not in compliance mode).
  let amount = Math.round(Number(body.amount));
  let checkoutId: string | null = null;
  if (typeof body.checkout_id === "string") {
    const { data: pc } = await admin.from("pending_checkouts").select("id, user_id, total, status").eq("id", body.checkout_id).maybeSingle();
    if (!pc || pc.user_id !== user.id || pc.status !== "pending") return json({ error: "Commande introuvable ou déjà payée" }, 404);
    checkoutId = pc.id; amount = Math.ceil(Number(pc.total));
  } else {
    const { data: strict } = await admin.rpc("compliance_mode");
    if (strict) return json({ error: "La recharge du portefeuille est momentanément indisponible : payez directement chaque achat." }, 403);
  }
  if (!Number.isFinite(amount) || amount < 100 || amount > 5_000_000) return json({ error: "Montant invalide (100 à 5 000 000 FCFA)" }, 400);

  const { data: profile } = await admin.from("profiles").select("full_name, phone").eq("user_id", user.id).maybeSingle();
  const phone = String(body.phone ?? profile?.phone ?? "").replace(/\D/g, "");
  const fromPhone = Object.entries(PREFIX).find(([p]) => phone.startsWith(p))?.[1];
  const country = (String(body.country ?? "").toUpperCase().match(/^[A-Z]{2}$/)?.[0]) ?? fromPhone ?? "TG";

  const { data: routes } = await admin.from("payment_routes").select("provider").eq("country", country).eq("enabled", true).order("priority");
  const available = (routes ?? []).map((r) => r.provider as Provider).filter(configured);
  const provider = available.includes(body.provider as Provider) ? (body.provider as Provider) : available[0];
  if (!provider) return json({ error: "Le paiement en ligne n'est pas encore disponible dans votre pays. Utilisez le paiement à la livraison si le vendeur l'accepte.", code: "no_provider", country }, 503);

  // FedaPay keeps its own function and table.
  if (provider === "fedapay") {
    const res = await fetch(`${url}/functions/v1/fedapay-checkout`, {
      method: "POST", headers: { Authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY")!, "Content-Type": "application/json" },
      body: JSON.stringify({ amount, checkout_id: checkoutId ?? undefined, phone, prefix: `+${phone.slice(0, 3)}`, return_path: body.return_path }),
    });
    const data = await res.json().catch(() => ({}));
    return json({ ...data, provider, available }, res.status);
  }

  // Charge in the country's currency (FCFA amounts converted for Ghana and Nigeria).
  const currency = CURRENCY_BY_COUNTRY[country] ?? "XOF";
  let charge = amount;
  if (currency === "XOF" || currency === "XAF") charge = Math.ceil(amount / 5) * 5;   // CinetPay: multiples of 5
  else {
    const { data: cur } = await admin.from("currencies").select("xof_per_unit").eq("code", currency).maybeSingle();
    if (!cur?.xof_per_unit) return json({ error: "Devise indisponible" }, 503);
    charge = Math.ceil((amount / Number(cur.xof_per_unit)) * 100) / 100;
  }
  const returnPath = typeof body.return_path === "string" && body.return_path.startsWith("/") && !body.return_path.startsWith("//") ? body.return_path.slice(0, 200) : "/wallet";
  const { data: row, error } = await admin.from("provider_payments").insert({
    provider, user_id: user.id, amount, charge_amount: charge, charge_currency: currency, country, checkout_id: checkoutId, return_path: returnPath,
  }).select("id").single();
  if (error || !row) { console.error("checkout row", error?.code); return json({ error: "Impossible de préparer le paiement" }, 500); }

  const site = (Deno.env.get("SITE_URL") ?? req.headers.get("origin") ?? "").replace(/\/$/, "");
  const [firstname, ...rest] = (profile?.full_name || user.email?.split("@")[0] || "Client").trim().split(/\s+/);
  try {
    const paymentUrl = await createPayment(provider, {
      id: row.id, amount: charge, currency, country,
      description: checkoutId ? `Commande MIYASHI (${amount} FCFA)` : `Recharge MIYASHI (${amount} FCFA)`,
      notifyUrl: `${url}/functions/v1/pay-webhook?provider=${provider}`,
      returnUrl: `${site}${checkoutId ? "/checkout/return" : "/wallet"}?pay=${row.id}&provider=${provider}`,
      customer: { firstname, lastname: rest.join(" ") || "MIYASHI", email: user.email ?? undefined, phone: phone || undefined },
    });
    return json({ payment_url: paymentUrl, transaction_id: row.id, provider, available });
  } catch (e) {
    console.error("pay-checkout", provider, e instanceof Error ? e.message : "error");
    await admin.from("provider_payments").update({ status: "failed" }).eq("id", row.id);
    return json({ error: "Le service de paiement est indisponible. Réessayez ou choisissez un autre moyen." }, 502);
  }
});
