import { z } from "zod";
import { aiRoute } from "@/lib/ai/route";
import { followUpMessage, leadInsight } from "@/lib/ai/features";
import { AIError } from "@/lib/ai/client";

const Body = z.object({ lead_id: z.uuid(), task: z.enum(["insight", "followup"]), channel: z.enum(["whatsapp", "email", "call_script"]).optional(), tone: z.string().max(60).optional() });

export const POST = aiRoute("sales", async (ctx, body) => {
  const p = Body.safeParse(body);
  if (!p.success) throw new AIError("Invalid request", 400);
  if (p.data.task === "followup") return followUpMessage(ctx, p.data.lead_id, p.data.channel ?? "whatsapp", p.data.tone);
  const insight = await leadInsight(ctx, p.data.lead_id);
  // Storing an AI summary/score on the lead is an annotation, not a booking or quotation change.
  await ctx.supabase.from("leads").update({ ai_summary: insight.summary, ai_score: insight.score })
    .eq("id", p.data.lead_id).eq("tenant_id", ctx.tenant.id);
  return insight;
});
