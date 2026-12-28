import { aiRoute } from "@/lib/ai/route";
import { businessSummary } from "@/lib/ai/features";

export const POST = aiRoute(null, async (ctx) => businessSummary(ctx));
