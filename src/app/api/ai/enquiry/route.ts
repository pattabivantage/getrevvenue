import { aiRoute } from "@/lib/ai/route";
import { extractEnquiry } from "@/lib/ai/features";
import { AIError } from "@/lib/ai/client";

export const POST = aiRoute("sales", async (ctx, body) => {
  const message = String(body.message ?? "").trim();
  if (message.length < 10) throw new AIError("Paste the customer's message (at least 10 characters).", 400);
  return extractEnquiry(ctx, message);
});
