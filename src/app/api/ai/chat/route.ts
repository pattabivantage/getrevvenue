import { z } from "zod";
import { aiRoute } from "@/lib/ai/route";
import { runAssistant } from "@/lib/ai/assistant";
import { AIError } from "@/lib/ai/client";

const Body = z.object({ conversation_id: z.uuid().nullish(), message: z.string().trim().min(1).max(4000) });

export const POST = aiRoute(null, async (ctx, body) => {
  const p = Body.safeParse(body);
  if (!p.success) throw new AIError("Type a message", 400);
  const sb = ctx.supabase;

  let conversationId = p.data.conversation_id ?? null;
  if (conversationId) {
    const { data } = await sb.from("ai_conversations").select("id").eq("id", conversationId).eq("tenant_id", ctx.tenant.id).maybeSingle();
    if (!data) throw new AIError("Conversation not found", 404);
  } else {
    const { data, error } = await sb.from("ai_conversations")
      .insert({ tenant_id: ctx.tenant.id, user_id: ctx.user.id, title: p.data.message.slice(0, 60) }).select("id").single();
    if (error) throw new AIError(error.message, 500);
    conversationId = data.id;
  }

  const { data: prior } = await sb.from("ai_messages").select("role, content")
    .eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(20);
  const history = [...(prior ?? [])].reverse() as { role: "user" | "assistant"; content: string }[];
  history.push({ role: "user", content: p.data.message });

  await sb.from("ai_messages").insert({ tenant_id: ctx.tenant.id, conversation_id: conversationId, role: "user", content: p.data.message });
  const out = await runAssistant(ctx, history);
  const { data: saved, error } = await sb.from("ai_messages").insert({
    tenant_id: ctx.tenant.id, conversation_id: conversationId, role: "assistant", content: out.text,
    proposal: out.proposal ?? null, proposal_status: out.proposal ? "pending" : null,
  }).select("id, role, content, proposal, proposal_status, created_at").single();
  if (error) throw new AIError(error.message, 500);
  await sb.from("ai_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
  return { conversation_id: conversationId, message: saved, tools: out.used };
});
