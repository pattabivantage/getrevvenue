import { z } from "zod";
import { aiRoute } from "@/lib/ai/route";
import { suggestQuotation } from "@/lib/ai/features";
import { AIError } from "@/lib/ai/client";

const Body = z.object({
  enquiry_id: z.uuid().nullish(), hall_ids: z.array(z.uuid()).min(1, "Pick at least one hall"),
  slot: z.enum(["morning", "evening", "full_day"]), guest_count: z.number().int().nullish(),
  services: z.string().max(2000).default(""), budget: z.number().nullish(),
});

// Returns a DRAFT only. The quotation is saved when the user reviews it and clicks save.
export const POST = aiRoute("sales", async (ctx, body) => {
  const p = Body.safeParse(body);
  if (!p.success) throw new AIError(p.error.issues[0]?.message ?? "Invalid request", 400);
  return suggestQuotation(ctx, p.data);
});
