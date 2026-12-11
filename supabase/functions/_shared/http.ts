import { createClient, type SupabaseClient, type User } from "npm:@supabase/supabase-js@2";

// CORS: only our own sites may call these functions from a browser (production, Vercel previews,
// the Android app and local development). Webhooks and cron calls send no Origin and are unaffected.
const ALLOWED_ORIGINS = [
  Deno.env.get("SITE_URL")?.replace(/\/$/, ""), "https://miyashiafrica-hub.vercel.app",
  "https://localhost", "capacitor://localhost", "http://localhost:8080", "http://localhost:5173",
].filter(Boolean) as string[];
const PREVIEW_ORIGIN = /^https:\/\/miyashiafrica-[a-z0-9-]+-joseph-ata-quams-projects\.vercel\.app$/;
export const isAllowedOrigin = (origin: string | null) => !!origin && (ALLOWED_ORIGINS.includes(origin) || PREVIEW_ORIGIN.test(origin));

export const cors = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGINS[0] ?? "https://miyashiafrica-hub.vercel.app",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret, x-miyashi-device",
  "Vary": "Origin",
};

// The admin console's approved-device token is forwarded so the database sees the same device as the browser.
export function deviceHeaders(req: Request, authorization: string): Record<string, string> {
  const h: Record<string, string> = { Authorization: authorization };
  const d = req.headers.get("x-miyashi-device");
  if (d && /^[0-9a-f]{64}$/.test(d)) h["x-miyashi-device"] = d;
  return h;
}


/** Deno.serve with the CORS allow-list applied to every response (and preflight). Pass openCors for public APIs. */
export function serve(handler: (req: Request) => Response | Promise<Response>, opts: { openCors?: boolean } = {}) {
  Deno.serve(async (req) => {
    const origin = req.headers.get("Origin");
    const allow = opts.openCors ? "*" : isAllowedOrigin(origin) ? origin! : cors["Access-Control-Allow-Origin"];
    let res: Response;
    try { res = await handler(req); } catch (e) {
      console.error("unhandled", e instanceof Error ? e.message : "error");
      res = new Response(JSON.stringify({ error: "Erreur interne" }), { status: 500, headers: { "Content-Type": "application/json" } });
    }
    const headers = new Headers(res.headers);
    headers.set("Access-Control-Allow-Origin", allow);
    headers.set("Vary", "Origin");
    if (!headers.has("Access-Control-Allow-Headers")) headers.set("Access-Control-Allow-Headers", cors["Access-Control-Allow-Headers"]);
    headers.set("X-Content-Type-Options", "nosniff");
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  });
}

/** Constant-time comparison of two secrets (no early exit that leaks the matching prefix length). */
export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

export const adminClient = (): SupabaseClient =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

export async function getUser(req: Request): Promise<User | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: deviceHeaders(req, auth) }, auth: { persistSession: false },
  });
  const { data } = await client.auth.getUser();
  return data?.user ?? null;
}

/** Client acting as the caller (their JWT, so RLS and aal checks apply). */
export function userClient(req: Request) {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: deviceHeaders(req, req.headers.get("Authorization") ?? "") }, auth: { persistSession: false },
  });
}

/** True only for an admin whose session passed two-factor authentication (is_admin() checks aal2 in the JWT). */
export async function isAdminWith2fa(req: Request): Promise<boolean> {
  const { data, error } = await userClient(req).rpc("is_admin");
  return !error && data === true;
}

/** True when the call comes from our database (pg_net) or cron with the shared internal secret. */
export async function isInternal(req: Request): Promise<boolean> {
  const provided = req.headers.get("x-cron-secret");
  if (!provided) return false;
  const env = Deno.env.get("CRON_SECRET");
  if (env && safeEqual(provided, env)) return true;
  const { data } = await adminClient().rpc("verify_cron_secret", { p_secret: provided });
  return data === true;
}

/** Fixed-window rate limit backed by the database (atomic). Returns true when the call is allowed.
 *  failOpen: payments keep working if the limiter is down; everything else (AI, messaging) fails closed. */
export async function rateLimit(key: string, max: number, windowSeconds: number, failOpen = false): Promise<boolean> {
  const { data, error } = await adminClient().rpc("hit_rate_limit", { p_key: key, p_max: max, p_window: windowSeconds });
  return error ? failOpen : data === true;
}

/** Caller IP: the edge network's own header first; otherwise the right-most forwarded entry (added by our proxy, not the client). */
export const clientIp = (req: Request) => {
  const edge = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip");
  if (edge) return edge.trim();
  const parts = (req.headers.get("x-forwarded-for") ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  return parts.at(-1) ?? "unknown";
};
