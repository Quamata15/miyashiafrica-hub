// Creates a FedaPay transaction and returns the hosted payment URL (mobile money or card).
// Two uses: a wallet top-up {amount}, or paying a checkout directly {checkout_id} — the
// amount then comes from the server-side pending checkout and the order is placed as soon
// as FedaPay confirms the payment.
import { createClient } from "npm:@supabase/supabase-js@2";
import { fedapay, fedapayEnv, fedapayReadiness, unwrapTransaction } from "../_shared/fedapay.ts";
import { serve } from "../_shared/http.ts";

const cors = {
  "Access-Control-Allow-Origin": "https://miyashiafrica-hub.vercel.app",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const COUNTRY_BY_PREFIX: Record<string, string> = {
  "+228": "tg", "+229": "bj", "+225": "ci", "+221": "sn", "+223": "ml",
  "+226": "bf", "+227": "ne", "+224": "gn", "+237": "cm",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Connexion requise" }, 401);
  {
    const { data: allowed } = await createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
      .rpc("hit_rate_limit", { p_key: `fedapay:${user.id}`, p_max: 10, p_window: 600 });
    if (allowed === false) return json({ error: "Trop de tentatives de paiement, patientez 10 minutes" }, 429);
  }

  // Not configured yet: say so plainly instead of a generic provider error (no FedaPay call is made).
  if (!fedapayReadiness().key_set) return json({ error: "Le paiement mobile money n'est pas encore ouvert sur MIYASHI. Réessayez bientôt.", code: "PAYMENTS_NOT_CONFIGURED" }, 503);

  let body: { amount?: number; phone?: string; prefix?: string; return_path?: string; checkout_id?: string };
  try { body = await req.json(); } catch { return json({ error: "Requête invalide" }, 400); }

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let checkoutId: string | null = null;
  let amount = Math.round(Number(body.amount));
  if (typeof body.checkout_id === "string") {
    const { data: pc } = await admin.from("pending_checkouts").select("id, user_id, total, status").eq("id", body.checkout_id).maybeSingle();
    if (!pc || pc.user_id !== user.id || pc.status !== "pending") return json({ error: "Commande introuvable ou déjà payée" }, 404);
    checkoutId = pc.id;
    amount = Math.ceil(Number(pc.total));
  }
  if (!checkoutId) {
    // Compliance mode: no free top-up, only purchases paid directly.
    const { data: strict } = await admin.rpc("compliance_mode");
    if (strict) return json({ error: "La recharge du portefeuille est momentanément indisponible : payez directement chaque achat." }, 403);
  }
  if (!Number.isFinite(amount) || amount < 100 || amount > 5_000_000) {
    return json({ error: "Montant invalide (100 à 5 000 000 FCFA)" }, 400);
  }
  const returnPath = typeof body.return_path === "string" && body.return_path.startsWith("/") && !body.return_path.startsWith("//")
    ? body.return_path.slice(0, 200) : "/wallet";

  const { data: profile } = await admin.from("profiles").select("full_name, phone").eq("user_id", user.id).maybeSingle();
  const [firstname, ...rest] = (profile?.full_name || user.email?.split("@")[0] || "Client").trim().split(/\s+/);
  const lastname = rest.join(" ") || "MIYASHI";
  const digits = String(body.phone ?? profile?.phone ?? "").replace(/\D/g, "");
  const country = COUNTRY_BY_PREFIX[body.prefix ?? ""] ?? "tg";

  const { data: row, error: rowErr } = await admin.from("fedapay_transactions")
    .insert({ user_id: user.id, amount, return_path: returnPath, checkout_id: checkoutId, env: fedapayEnv() }).select("id").single();
  if (rowErr) { console.error("checkout row", rowErr.code); return json({ error: "Impossible de préparer le paiement" }, 500); }

  const siteUrl = (Deno.env.get("SITE_URL") ?? req.headers.get("origin") ?? "").replace(/\/$/, "");
  try {
    const created = unwrapTransaction(await fedapay("/transactions", {
      method: "POST",
      body: {
        description: checkoutId ? `Commande MIYASHI (${amount} FCFA)` : `Recharge portefeuille MIYASHI (${amount} FCFA)`,
        amount,
        currency: { iso: "XOF" },
        callback_url: checkoutId ? `${siteUrl}/checkout/return?topup=${row.id}` : `${siteUrl}/wallet?topup=${row.id}`,
        merchant_reference: row.id,
        customer: {
          firstname, lastname,
          email: user.email,
          ...(digits.length >= 8 ? { phone_number: { number: digits, country } } : {}),
        },
      },
    }));
    const fedapayId = Number(created.id);
    await admin.from("fedapay_transactions").update({ fedapay_id: fedapayId }).eq("id", row.id);

    const token = await fedapay<{ token?: string; url?: string }>(`/transactions/${fedapayId}/token`, { method: "POST" });
    if (!token.url) throw new Error("No payment URL");
    return json({ payment_url: token.url, transaction_id: row.id });
  } catch (e) {
    console.error("fedapay-checkout", e instanceof Error ? e.message : "error");
    await admin.from("fedapay_transactions").update({ status: "failed" }).eq("id", row.id);
    return json({ error: "Le service de paiement est indisponible. Réessayez." }, 502);
  }
});
