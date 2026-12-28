import { aiRoute } from "@/lib/ai/route";
import { prioritizeLeads } from "@/lib/ai/features";

export const POST = aiRoute("sales", async (ctx) => prioritizeLeads(ctx));
