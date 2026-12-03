// Free LLM pool for MIYASHI's AI features, after the idea of freellmpool
// (github.com/0xzr/freellmpool, MIT): several OpenAI-compatible providers tried in order,
// moving on when one is rate limited, down or returns nothing.
//
// - Providers with your own free key come first (better limits, clearer terms):
//   GROQ_API_KEY, GEMINI_API_KEY, MISTRAL_API_KEY, CEREBRAS_API_KEY, OPENROUTER_API_KEY.
// - Then keyless public endpoints (OVHcloud AI Endpoints, LLM7, Pollinations, Kilo Gateway).
//   Their free routes may be logged by the provider: "sensitive" calls (CVs, interviews,
//   wallet and order details) never use them.
// - FREE_AI=off disables the pool entirely.

type Provider = { id: string; base: string; key?: string; keyless: boolean; models: string[] };
export type ChatMsg = { role: "system" | "user" | "assistant"; content: string };

function providers(sensitive: boolean): Provider[] {
  const env = (k: string) => Deno.env.get(k) || undefined;
  const keyed: Provider[] = [
    { id: "groq", base: "https://api.groq.com/openai/v1", key: env("GROQ_API_KEY"), keyless: false, models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"] },
    { id: "gemini", base: "https://generativelanguage.googleapis.com/v1beta/openai", key: env("GEMINI_API_KEY"), keyless: false, models: ["gemini-2.5-flash"] },
    { id: "mistral", base: "https://api.mistral.ai/v1", key: env("MISTRAL_API_KEY"), keyless: false, models: ["mistral-small-latest"] },
    { id: "cerebras", base: "https://api.cerebras.ai/v1", key: env("CEREBRAS_API_KEY"), keyless: false, models: ["gpt-oss-120b"] },
    { id: "openrouter", base: "https://openrouter.ai/api/v1", key: env("OPENROUTER_API_KEY"), keyless: false, models: ["google/gemma-4-31b-it:free"] },
  ].filter((p) => p.key);
  if (sensitive) return keyed;
  const keyless: Provider[] = [
    { id: "ovh", base: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1", keyless: true, models: ["Meta-Llama-3_3-70B-Instruct", "gpt-oss-120b", "Mistral-Small-3.2-24B-Instruct-2506"] },
    { id: "llm7", base: "https://api.llm7.io/v1", key: env("LLM7_API_KEY"), keyless: true, models: ["default", "fast"] },
    { id: "pollinations", base: "https://text.pollinations.ai/openai", keyless: true, models: ["openai-fast"] },
    { id: "kilo", base: "https://api.kilo.ai/api/gateway", keyless: true, models: ["kilo-auto/free"] },
  ];
  return [...keyed, ...keyless];
}

export const freeAiEnabled = () => (Deno.env.get("FREE_AI") ?? "on") !== "off";
export const freeAiHasKeyed = () => providers(true).length > 0;
/** Names of the providers configured with your own key (never the keys). */
export const keyedProviderIds = () => providers(true).map((p) => p.id);

// Providers that answered 429 recently are skipped for a while (per function instance).
const cooldown = new Map<string, number>();

/** One chat completion from the first provider that answers. Returns null if all fail. */
export async function freeChat(messages: ChatMsg[], opts: { sensitive?: boolean; maxTokens?: number; json?: boolean; timeoutMs?: number } = {}): Promise<string | null> {
  if (!freeAiEnabled()) return null;
  const errors: string[] = [];
  for (const p of providers(!!opts.sensitive)) {
    if ((cooldown.get(p.id) ?? 0) > Date.now()) continue;
    for (const model of p.models) {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 25_000);
      try {
        const res = await fetch(`${p.base}/chat/completions`, {
          method: "POST", signal: ctrl.signal,
          headers: { "Content-Type": "application/json", ...(p.key ? { Authorization: `Bearer ${p.key}` } : {}) },
          body: JSON.stringify({
            model, messages, temperature: 0.3, max_tokens: opts.maxTokens ?? 1200,
            ...(opts.json && !["pollinations", "kilo"].includes(p.id) ? { response_format: { type: "json_object" } } : {}),
          }),
        });
        if (res.status === 429) { cooldown.set(p.id, Date.now() + 10 * 60_000); errors.push(`${p.id}:429`); break; }
        if (!res.ok) { errors.push(`${p.id}/${model}:${res.status}`); continue; }
        const data = await res.json().catch(() => null);
        const text: string | undefined = data?.choices?.[0]?.message?.content;
        if (text && text.trim()) return text.trim();
        errors.push(`${p.id}/${model}:empty`);
      } catch (e) {
        errors.push(`${p.id}/${model}:${(e as Error).name}`);
      } finally { clearTimeout(t); }
    }
  }
  console.error("freeChat: all providers failed", errors.join(", "));
  return null;
}

/** Same, expecting a JSON object back (extracted from the text when the model adds prose). */
export async function freeJSON<T>(system: string, user: string, schema: Record<string, unknown>, opts: { sensitive?: boolean; maxTokens?: number } = {}): Promise<T | null> {
  const text = await freeChat([
    { role: "system", content: `${system}\n\nRéponds UNIQUEMENT avec un objet JSON valide, sans texte autour, conforme à ce schéma JSON :\n${JSON.stringify(schema)}` },
    { role: "user", content: user },
  ], { ...opts, json: true });
  if (!text) return null;
  const raw = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const start = raw.indexOf("{"), end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const obj = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
    // Small free models often skip optional-looking fields: fill them with neutral values
    // from the schema (first enum value, empty string, 0, [], false, {}).
    const props = (schema.properties ?? {}) as Record<string, { type?: string | string[]; enum?: unknown[] }>;
    const req = (schema.required as string[] | undefined) ?? [];
    let missing = 0;
    for (const k of req) {
      if (obj[k] !== undefined && obj[k] !== null) continue;
      missing++;
      const p = props[k] ?? {};
      const t = Array.isArray(p.type) ? p.type[0] : p.type;
      obj[k] = p.enum?.length ? p.enum[0] : t === "string" ? "" : t === "integer" || t === "number" ? 0 : t === "array" ? [] : t === "boolean" ? false : {};
    }
    if (req.length && missing === req.length) return null;
    return obj as T;
  } catch {
    console.error("freeJSON: invalid JSON", raw.length);   // content left out: it can quote user text
    return null;
  }
}
