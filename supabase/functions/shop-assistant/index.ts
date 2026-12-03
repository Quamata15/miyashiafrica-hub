// Personal AI assistant: answers a customer's message on behalf of a business (shop, provider,
// freelancer), from its catalogue, prices (promotions included), hours and delivery rules. Called by
// the database when a customer writes to an owner whose assistant is on (Business plan or Assistant
// add-on, monthly quota). It proposes an order link or a booking link, and hands over when needed.
import { adminClient, json, isInternal, rateLimit, serve } from "../_shared/http.ts";
import { aiConfigured } from "../_shared/ai.ts";
import { askReply, buildSystem, finalize, loadContext, siteUrl, type Reply } from "../_shared/shop_assistant.ts";

serve(async (req) => {
  if (!(await isInternal(req))) return json({ error: "Unauthorized" }, 401);
  const { message_id } = await req.json().catch(() => ({}));
  if (typeof message_id !== "string") return json({ error: "bad request" }, 400);
  if (!aiConfigured()) return json({ skipped: "ai_not_configured" });
  const db = adminClient();

  const { data: m } = await db.from("messages").select("id, conversation_id, sender_id, receiver_id, content, message_type, is_ai, created_at").eq("id", message_id).maybeSingle();
  if (!m || m.is_ai || !m.receiver_id) return json({ skipped: "no_message" });
  const owner = m.receiver_id as string;

  // Only the latest customer message of a burst gets an answer; never while the owner handles it.
  const [{ data: conv }, { data: newer }, { data: cfg }] = await Promise.all([
    db.from("conversations").select("assistant_paused_until").eq("id", m.conversation_id).maybeSingle(),
    db.from("messages").select("id").eq("conversation_id", m.conversation_id).gt("created_at", m.created_at).limit(1),
    db.from("shop_assistants").select("*").eq("owner_id", owner).maybeSingle(),
  ]);
  if (!cfg?.enabled) return json({ skipped: "disabled" });
  if (conv?.assistant_paused_until && new Date(conv.assistant_paused_until) > new Date()) return json({ skipped: "paused" });
  if (newer?.length) return json({ skipped: "newer_message" });

  // One customer cannot drain the business's monthly quota: at most 10 automatic replies per hour each.
  if (!(await rateLimit(`assist:${m.sender_id}:${owner}`, 10, 3600))) return json({ skipped: "rate" });

  // Voice notes are not understood yet: say so (counts as one reply).
  if (m.message_type === "audio") {
    if (!(await db.rpc("take_assistant_reply", { p_owner: owner })).data) return json({ skipped: "quota" });
    await post(db, m, owner, "Merci pour votre message vocal 🙏 Je suis l'assistant virtuel et je ne peux pas encore les écouter : pouvez-vous l'écrire ? Sinon, le responsable vous répondra dès que possible.");
    return json({ replied: true });
  }

  const { data: allowed } = await db.rpc("take_assistant_reply", { p_owner: owner });
  if (!allowed) return json({ skipped: "quota" });

  const [ctx, { data: history }] = await Promise.all([
    loadContext(db, owner),
    db.from("messages").select("sender_id, content, message_type, is_ai").eq("conversation_id", m.conversation_id).order("created_at", { ascending: false }).limit(14),
  ]);
  const transcript = (history ?? []).reverse().map((h) =>
    `${h.sender_id === owner ? (h.is_ai ? "Assistant" : "Commerçant") : "Client"} : ${h.message_type === "text" ? h.content : `[${h.message_type}]`}`).join("\n");

  let out: Reply | null = null;
  try {
    out = await askReply(buildSystem(ctx, cfg), transcript);
  } catch (e) {
    console.error("shop-assistant", e instanceof Error ? e.message : "error");
  }
  if (!out?.reply) return json({ skipped: "no_answer" });

  await post(db, m, owner, finalize(out, ctx, siteUrl()).content);

  if (out.action === "handoff") {
    await db.from("conversations").update({ assistant_paused_until: new Date(Date.now() + 2 * 3600_000).toISOString() }).eq("id", m.conversation_id);
    await db.from("notifications").insert({ user_id: owner, type: "order", title: "Un client a besoin de vous 🙋",
      message: `L'assistant vous passe la main : « ${String(m.content).slice(0, 120)} »`, data: { conversation_id: m.conversation_id } });
  }
  return json({ replied: true, action: out.action });
});

async function post(db: ReturnType<typeof adminClient>, m: { conversation_id: string; sender_id: string }, owner: string, content: string) {
  await db.from("messages").insert({ conversation_id: m.conversation_id, sender_id: owner, receiver_id: m.sender_id, content, is_ai: true, message_type: "text" });
  await db.from("conversations").update({ last_message_at: new Date().toISOString() }).eq("id", m.conversation_id);
}
