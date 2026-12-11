// FedaPay readiness for the admin console: what is configured (never the values), the environment the key selects,
// the webhook URL to paste in the FedaPay dashboard, and the latest transactions per environment.
// Admins only, after two-factor authentication (is_admin() is true only at aal2).
import { createClient } from "npm:@supabase/supabase-js@2";
import { fedapayReadiness } from "../_shared/fedapay.ts";
import { serve } from "../_shared/http.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204 });
  const url = Deno.env.get("SUPABASE_URL")!;
  const supabase = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "", ...(/^[0-9a-f]{64}$/.test(req.headers.get("x-miyashi-device") ?? "") ? { "x-miyashi-device": req.headers.get("x-miyashi-device")! } : {}) } } });
  const { data: u } = await supabase.auth.getUser();
  if (!u?.user) return json({ error: "Connexion requise" }, 401);
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (isAdmin !== true) return json({ error: "Réservé aux administrateurs avec double authentification" }, 403);

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data: rows } = await admin.from("fedapay_transactions").select("env, status").gte("created_at", since).limit(5000);
  const stats: Record<string, Record<string, number>> = {};
  for (const r of rows ?? []) { const e = (stats[r.env] ??= {}); e[r.status] = (e[r.status] ?? 0) + 1; }

  return json({ ...fedapayReadiness(), webhook_url: `${url}/functions/v1/fedapay-webhook`, last_30_days: stats });
});
