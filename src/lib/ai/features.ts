import "server-only";
import { z } from "zod";
import { structured, UNTRUSTED_NOTE } from "./client";
import type { TenantContext } from "@/lib/context";
import { todayIn } from "@/lib/format";

// ------------------------------------------------- enquiry understanding
export const EnquiryExtraction = z.object({
  customer_name: z.string().nullable(),
  mobile: z.string().nullable(),
  event_type: z.string().nullable().describe("e.g. Wedding, Reception, Engagement, Birthday Party, Corporate Conference"),
  event_date: z.string().nullable().describe("ISO yyyy-mm-dd if a specific date is stated or clearly implied, else null"),
  slot: z.enum(["morning", "evening", "full_day"]).nullable(),
  guest_count: z.number().int().nullable(),
  budget: z.number().nullable().describe("Total budget in the business currency, as a plain number"),
  services: z.array(z.string()).describe("Services requested: catering, decoration, DJ, photography, parking, AV..."),
  special_requirements: z.array(z.string()),
  urgency: z.enum(["low", "medium", "high"]),
  summary: z.string().describe("One or two sentences"),
  suggested_reply: z.string().describe("A short, warm reply the sales executive could send"),
});
export type EnquiryExtraction = z.infer<typeof EnquiryExtraction>;

export async function extractEnquiry(ctx: TenantContext, message: string) {
  return structured({
    schema: EnquiryExtraction,
    effort: "low",
    system: `You help sales staff at "${ctx.tenant.name}", a hall and venue business, understand customer enquiries. ` +
      `Today is ${todayIn(ctx.tenant.timezone)} (${ctx.tenant.timezone}). Currency is ${ctx.tenant.currency}; ` +
      `convert amounts like "4 lakhs" to 400000. Use null when something is not stated; do not guess names or numbers. ${UNTRUSTED_NOTE}`,
    prompt: `<customer_message>\n${message.slice(0, 6000)}\n</customer_message>`,
  });
}

// ------------------------------------------------- lead summary & priority
export const LeadInsight = z.object({
  summary: z.string().describe("3-4 sentence summary of where this lead stands"),
  score: z.number().int().min(0).max(100).describe("Likelihood to convert"),
  priority: z.enum(["low", "medium", "high"]),
  reasons: z.array(z.string()).describe("2-4 short factors behind the score"),
  next_action: z.string(),
});

export async function leadInsight(ctx: TenantContext, leadId: string) {
  const data = await loadLead(ctx, leadId);
  return structured({
    schema: LeadInsight,
    effort: "medium",
    system: `You are a sales analyst for "${ctx.tenant.name}". Today is ${todayIn(ctx.tenant.timezone)}. ` +
      `Assess the lead from the data only. Currency: ${ctx.tenant.currency}. ${UNTRUSTED_NOTE}`,
    prompt: `<data>\n${JSON.stringify(data)}\n</data>`,
  });
}

export const FollowUp = z.object({
  channel: z.enum(["whatsapp", "email", "call_script"]),
  subject: z.string().nullable(),
  message: z.string(),
});

export async function followUpMessage(ctx: TenantContext, leadId: string, channel: "whatsapp" | "email" | "call_script", tone?: string) {
  const data = await loadLead(ctx, leadId);
  return structured({
    schema: FollowUp,
    effort: "low",
    system: `You write follow-up messages for sales staff at "${ctx.tenant.name}". Be warm, concise and specific to the ` +
      `customer's event. Never promise discounts or availability that the data does not show. Sign off as ` +
      `${ctx.user.full_name ?? "the sales team"}. ${UNTRUSTED_NOTE}`,
    prompt: `Channel: ${channel}${tone ? `\nTone: ${tone}` : ""}\n<data>\n${JSON.stringify(data)}\n</data>`,
  });
}

async function loadLead(ctx: TenantContext, leadId: string) {
  const sb = ctx.supabase;
  const { data: lead } = await sb.from("leads")
    .select("title, source, status, priority, event_type, event_date, guest_count, estimated_value, next_follow_up, created_at, customer:customers(full_name, city)")
    .eq("id", leadId).eq("tenant_id", ctx.tenant.id).single();
  if (!lead) throw new Error("Lead not found");
  const [{ data: acts }, { data: enqs }, { data: quotes }] = await Promise.all([
    sb.from("lead_activities").select("type, content, created_at").eq("lead_id", leadId).order("created_at", { ascending: false }).limit(15),
    sb.from("enquiries").select("event_date, slot, guest_count, budget, status, message, hall:halls(name)").eq("lead_id", leadId).limit(5),
    sb.from("quotations").select("quote_number, status, total, valid_until").eq("lead_id", leadId).limit(5),
  ]);
  return { today: todayIn(ctx.tenant.timezone), lead, activities: acts, enquiries: enqs, quotations: quotes };
}

// ------------------------------------------------- lead prioritisation
export const LeadRanking = z.object({
  ranked: z.array(z.object({ lead_id: z.string(), score: z.number().int().min(0).max(100), priority: z.enum(["low", "medium", "high"]), reason: z.string() })),
  overview: z.string(),
});

export async function prioritizeLeads(ctx: TenantContext) {
  const { data: leads } = await ctx.supabase.from("leads")
    .select("id, title, status, priority, source, event_date, guest_count, estimated_value, next_follow_up, updated_at")
    .eq("tenant_id", ctx.tenant.id).not("status", "in", "(won,lost)").order("updated_at", { ascending: false }).limit(40);
  if (!leads?.length) return { ranked: [], overview: "There are no open leads to prioritise." };
  const res = await structured({
    schema: LeadRanking,
    effort: "medium",
    system: `You prioritise a venue sales pipeline for "${ctx.tenant.name}". Today is ${todayIn(ctx.tenant.timezone)}. ` +
      `Rank leads by urgency × value × likelihood. Use only lead_id values from the data. ${UNTRUSTED_NOTE}`,
    prompt: `<data>\n${JSON.stringify(leads)}\n</data>`,
  });
  const valid = new Set(leads.map((l) => l.id));
  return { ...res, ranked: res.ranked.filter((r) => valid.has(r.lead_id)) };
}

// ------------------------------------------------- quotation suggestion
export const QuoteSuggestion = z.object({
  items: z.array(z.object({
    hall_id: z.string().nullable(),
    description: z.string(),
    quantity: z.number().positive(),
    unit_price: z.number().min(0),
  })),
  discount: z.number().min(0),
  notes: z.string(),
  rationale: z.string().describe("Why these lines and prices, for the human reviewer"),
});

export async function suggestQuotation(ctx: TenantContext, input: { enquiry_id?: string | null; hall_ids: string[]; slot: string; guest_count?: number | null; services: string; budget?: number | null }) {
  const { data: halls } = await ctx.supabase.from("halls")
    .select("id, name, capacity_seated, price_full_day, price_half_day, amenities").eq("tenant_id", ctx.tenant.id).in("id", input.hall_ids);
  let enquiry = null;
  if (input.enquiry_id) {
    const { data } = await ctx.supabase.from("enquiries").select("event_type, event_date, slot, guest_count, budget, message")
      .eq("id", input.enquiry_id).eq("tenant_id", ctx.tenant.id).single();
    enquiry = data;
  }
  const res = await structured({
    schema: QuoteSuggestion,
    effort: "medium",
    system: `You draft venue quotations for "${ctx.tenant.name}" in ${ctx.tenant.currency}. ` +
      `Always include each selected hall at its listed price for the slot (full_day → price_full_day, otherwise price_half_day) ` +
      `with its hall_id. Add other lines only for services the customer asked for, at typical market rates for the region; ` +
      `use null hall_id for them. Taxes (${ctx.tenant.tax_label}) are added later — do not include tax lines. ` +
      `A human will review and approve this draft before it is saved. ${UNTRUSTED_NOTE}`,
    prompt: `<data>\n${JSON.stringify({ halls, slot: input.slot, guest_count: input.guest_count, budget: input.budget, requested_services: input.services, enquiry })}\n</data>`,
  });
  const valid = new Set((halls ?? []).map((h) => h.id));
  return { ...res, items: res.items.map((i) => ({ ...i, hall_id: i.hall_id && valid.has(i.hall_id) ? i.hall_id : null })) };
}

// ------------------------------------------------- business performance
export const BusinessSummary = z.object({
  headline: z.string(),
  highlights: z.array(z.string()),
  risks: z.array(z.string()),
  recommendations: z.array(z.string()),
});

export async function businessSummary(ctx: TenantContext) {
  const { data: metrics, error } = await ctx.supabase.rpc("dashboard_metrics", { p_tenant: ctx.tenant.id, p_branch: ctx.branchId });
  if (error) throw new Error(error.message);
  return structured({
    schema: BusinessSummary,
    effort: "medium",
    system: `You are a business analyst for "${ctx.tenant.name}", a venue business. Write a crisp performance summary ` +
      `for the owner from the metrics. Amounts are in ${ctx.tenant.currency}. Be specific with numbers. ${UNTRUSTED_NOTE}`,
    prompt: `<data>\n${JSON.stringify(metrics)}\n</data>`,
  });
}
