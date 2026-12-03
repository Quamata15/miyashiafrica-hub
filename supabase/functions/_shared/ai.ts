// Thin wrapper over the Anthropic SDK for MIYASHI's AI features.
// With ANTHROPIC_API_KEY, Claude answers; without it (or if the call fails), the free LLM
// pool answers (see freellm.ts). Image inputs need Claude. Every feature degrades gracefully.
import Anthropic from "npm:@anthropic-ai/sdk";
import { freeAiEnabled, freeAiHasKeyed, freeChat, freeJSON } from "./freellm.ts";

export const MODEL = "claude-opus-5-5";
const hasClaude = () => !!Deno.env.get("ANTHROPIC_API_KEY");
/** Some AI is available. `sensitive` features (personal data) need Claude or a provider with your own key. */
export const aiConfigured = (sensitive = false) => hasClaude() || (freeAiEnabled() && (!sensitive || freeAiHasKeyed()));

const textOf = (c: Content) => typeof c === "string" ? c
  : c.flatMap((b) => (b.type === "text" ? [(b as { text: string }).text] : [])).join("\n");
const hasImage = (c: Content) => typeof c !== "string" && c.some((b) => b.type === "image" || b.type === "document");

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic());

type Effort = "low" | "medium" | "high";
type Content = Anthropic.Beta.BetaContentBlockParam[] | string;

/** One call that must return JSON matching `schema`. Returns null on refusal or invalid output. */
export async function askJSON<T>(system: string, content: Content, schema: Record<string, unknown>,
  opts: { effort?: Effort; maxTokens?: number; sensitive?: boolean } = {}): Promise<T | null> {
  if (!hasClaude()) return hasImage(content) ? null : freeJSON<T>(system, textOf(content), schema, { sensitive: opts.sensitive, maxTokens: opts.maxTokens });
  try { return await claudeJSON<T>(system, content, schema, opts); }
  catch (e) {
    console.error("claude failed, trying the free pool", e instanceof Error ? e.message : "error");
    return hasImage(content) ? null : freeJSON<T>(system, textOf(content), schema, { sensitive: opts.sensitive, maxTokens: opts.maxTokens });
  }
}

async function claudeJSON<T>(system: string, content: Content, schema: Record<string, unknown>,
  opts: { effort?: Effort; maxTokens?: number } = {}): Promise<T | null> {
  const res = await getClient().beta.messages.create({
    model: MODEL,
    max_tokens: opts.maxTokens ?? 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: opts.effort ?? "low", format: { type: "json_schema", schema } },
    system,
    messages: [{ role: "user", content }],
  } as Anthropic.Beta.MessageCreateParamsNonStreaming);
  if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") return null;
  const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  try { return JSON.parse(text) as T; } catch { return null; }
}

/** Free-text answer for a conversation. Returns null on refusal. */
export async function askText(system: string, messages: Anthropic.Beta.BetaMessageParam[],
  opts: { effort?: Effort; maxTokens?: number; sensitive?: boolean } = {}): Promise<string | null> {
  const free = () => freeChat([{ role: "system", content: system },
    ...messages.map((m) => ({ role: m.role, content: textOf(m.content as Content) }))], { sensitive: opts.sensitive, maxTokens: opts.maxTokens });
  if (!hasClaude()) return free();
  try { return await claudeText(system, messages, opts); }
  catch (e) { console.error("claude failed, trying the free pool", e instanceof Error ? e.message : "error"); return free(); }
}

async function claudeText(system: string, messages: Anthropic.Beta.BetaMessageParam[],
  opts: { effort?: Effort; maxTokens?: number } = {}): Promise<string | null> {
  const res = await getClient().beta.messages.create({
    model: MODEL,
    max_tokens: opts.maxTokens ?? 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: opts.effort ?? "low" },
    system,
    messages,
  } as Anthropic.Beta.MessageCreateParamsNonStreaming);
  if (res.stop_reason === "refusal") return null;
  return res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim() || null;
}
