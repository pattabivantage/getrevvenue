import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { AI_MODEL, AI_PROVIDER, AIError, FALLBACK, NOT_CONFIGURED, aiConfigured, anthropic, toAIError, UNTRUSTED_NOTE } from "./client";
import { openRouterChat, type ORMessage, type ORTool } from "./openrouter";
import type { TenantContext } from "@/lib/context";
import { todayIn } from "@/lib/format";

type Tool = Anthropic.Beta.BetaTool;
type Msg = Anthropic.Beta.BetaMessageParam;

export type QuotationProposal = {
  kind: "quotation";
  customer_id: string; customer_name?: string; branch_id: string; enquiry_id?: string | null;
  event_date?: string | null; slot?: "morning" | "evening" | "full_day" | null;
  discount: number; notes?: string | null;
  items: { hall_id?: string | null; description: string; quantity: number; unit_price: number }[];
};

const obj = (properties: Record<string, unknown>, required: string[] = []) =>
  ({ type: "object" as const, properties, required, additionalProperties: false });
const DATE = { type: "string", description: "yyyy-mm-dd" };

// Read-only tools. Every query is scoped to the caller's tenant AND runs under RLS.
const TOOLS: Tool[] = [
  { name: "get_business_metrics", description: "Key business metrics: revenue this month, outstanding invoices, upcoming bookings, open enquiries, conversion rate, hall utilisation, revenue by month, leads by status, upcoming events.", input_schema: obj({}) },
  { name: "search_customers", description: "Find customers by name, mobile or city.", input_schema: obj({ query: { type: "string" } }, ["query"]) },
  { name: "list_enquiries", description: "List enquiries, optionally filtered by status and event-date range.", input_schema: obj({ status: { type: "string", enum: ["open", "quoted", "converted", "lost", "cancelled"] }, from_date: DATE, to_date: DATE, limit: { type: "integer" } }) },
  { name: "list_leads", description: "List sales leads with status, priority, value and follow-up date.", input_schema: obj({ status: { type: "string", enum: ["new", "contacted", "qualified", "proposal", "negotiation", "won", "lost"] }, limit: { type: "integer" } }) },
  { name: "list_halls", description: "All halls with venue, branch, capacity and full/half-day pricing.", input_schema: obj({}) },
  { name: "check_availability", description: "Check which halls are free on a date and slot.", input_schema: obj({ date: DATE, slot: { type: "string", enum: ["morning", "evening", "full_day"] } }, ["date", "slot"]) },
  { name: "list_bookings", description: "Bookings in an event-date range.", input_schema: obj({ from_date: DATE, to_date: DATE, status: { type: "string", enum: ["confirmed", "completed", "cancelled"] } }, ["from_date", "to_date"]) },
  { name: "list_invoices", description: "Invoices; 'outstanding' returns unpaid and partially paid ones.", input_schema: obj({ filter: { type: "string", enum: ["outstanding", "paid", "all"] }, limit: { type: "integer" } }, ["filter"]) },
  { name: "revenue_between", description: "Payments collected between two dates, with totals by method and by branch.", input_schema: obj({ from_date: DATE, to_date: DATE }, ["from_date", "to_date"]) },
  {
    name: "propose_quotation",
    description: "Draft a quotation for a customer. This does NOT save anything: the draft is shown to the user, who must review and approve it. Use hall prices from list_halls.",
    input_schema: obj({
      customer_id: { type: "string" }, branch_id: { type: "string" }, enquiry_id: { type: "string" },
      event_date: DATE, slot: { type: "string", enum: ["morning", "evening", "full_day"] },
      discount: { type: "number" }, notes: { type: "string" },
      items: { type: "array", items: obj({ hall_id: { type: "string" }, description: { type: "string" }, quantity: { type: "number" }, unit_price: { type: "number" } }, ["description", "quantity", "unit_price"]) },
    }, ["customer_id", "branch_id", "items"]),
  },
];

const ProposalInput = z.object({
  customer_id: z.uuid(), branch_id: z.uuid(), enquiry_id: z.uuid().nullish(),
  event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(), slot: z.enum(["morning", "evening", "full_day"]).nullish(),
  discount: z.number().min(0).default(0), notes: z.string().max(2000).nullish(),
  items: z.array(z.object({ hall_id: z.uuid().nullish(), description: z.string().min(1), quantity: z.number().positive(), unit_price: z.number().min(0) })).min(1),
});

async function runTool(ctx: TenantContext, name: string, input: Record<string, unknown>): Promise<{ result: unknown; proposal?: QuotationProposal }> {
  const sb = ctx.supabase;
  const t = ctx.tenant.id;
  const limit = Math.min(Number(input.limit ?? 25), 50);
  switch (name) {
    case "get_business_metrics": {
      const { data, error } = await sb.rpc("dashboard_metrics", { p_tenant: t, p_branch: ctx.branchId });
      if (error) throw error;
      return { result: data };
    }
    case "search_customers": {
      const q = String(input.query ?? "").replace(/[%,()]/g, " ").trim();
      const { data } = await sb.from("customers").select("id, full_name, mobile, city, address, created_at")
        .eq("tenant_id", t).or(`full_name.ilike.%${q}%,mobile.ilike.%${q}%,city.ilike.%${q}%`).limit(15);
      return { result: data };
    }
    case "list_enquiries": {
      let q = sb.from("enquiries").select("id, event_date, slot, event_type, guest_count, budget, status, created_at, branch_id, customer:customers(id, full_name, mobile), hall:halls(id, name)")
        .eq("tenant_id", t).order("event_date").limit(limit);
      if (input.status) q = q.eq("status", input.status as string);
      if (input.from_date) q = q.gte("event_date", input.from_date as string);
      if (input.to_date) q = q.lte("event_date", input.to_date as string);
      if (ctx.branchId) q = q.eq("branch_id", ctx.branchId);
      return { result: (await q).data };
    }
    case "list_leads": {
      let q = sb.from("leads").select("id, title, status, priority, source, event_date, guest_count, estimated_value, next_follow_up, ai_score, customer:customers(id, full_name)")
        .eq("tenant_id", t).order("updated_at", { ascending: false }).limit(limit);
      if (input.status) q = q.eq("status", input.status as string);
      return { result: (await q).data };
    }
    case "list_halls": {
      const { data } = await sb.from("halls").select("id, name, hall_type, capacity_seated, capacity_floating, price_full_day, price_half_day, amenities, branch_id, venue:venues(name), branch:branches(name)")
        .eq("tenant_id", t).eq("is_active", true);
      return { result: data };
    }
    case "check_availability": {
      const { data, error } = await sb.rpc("check_hall_availability", { p_tenant: t, p_date: input.date, p_slot: input.slot, p_branch: ctx.branchId });
      if (error) throw error;
      return { result: data };
    }
    case "list_bookings": {
      let q = sb.from("bookings").select("booking_number, event_date, slot, event_type, guest_count, status, total_amount, customer:customers(full_name), booking_halls(hall:halls!booking_halls_hall_fkey(name), sold_as:halls!booking_halls_sold_as_fkey(name))")
        .eq("tenant_id", t).gte("event_date", input.from_date as string).lte("event_date", input.to_date as string).order("event_date").limit(60);
      if (input.status) q = q.eq("status", input.status as string);
      if (ctx.branchId) q = q.eq("branch_id", ctx.branchId);
      return { result: (await q).data };
    }
    case "list_invoices": {
      let q = sb.from("invoices").select("invoice_number, issue_date, due_date, status, total, amount_paid, customer:customers(full_name)")
        .eq("tenant_id", t).order("issue_date", { ascending: false }).limit(limit);
      if (input.filter === "outstanding") q = q.in("status", ["issued", "partially_paid"]);
      if (input.filter === "paid") q = q.eq("status", "paid");
      return { result: (await q).data };
    }
    case "revenue_between": {
      const { data } = await sb.from("payments").select("amount, method, paid_at, invoice:invoices(branch:branches(name))")
        .eq("tenant_id", t).gte("paid_at", `${input.from_date}T00:00:00`).lte("paid_at", `${input.to_date}T23:59:59`).limit(2000);
      const rows = (data ?? []) as unknown as { amount: number; method: string; invoice: { branch: { name: string } | null } | null }[];
      const total = rows.reduce((s, r) => s + Number(r.amount), 0);
      const by = (k: (r: (typeof rows)[number]) => string) =>
        rows.reduce<Record<string, number>>((acc, r) => ({ ...acc, [k(r)]: (acc[k(r)] ?? 0) + Number(r.amount) }), {});
      return { result: { total, payments: rows.length, by_method: by((r) => r.method), by_branch: by((r) => r.invoice?.branch?.name ?? "Unknown") } };
    }
    case "propose_quotation": {
      const parsed = ProposalInput.safeParse(input);
      if (!parsed.success) return { result: { error: "Invalid draft: " + parsed.error.issues.map((i) => i.message).join("; ") } };
      const p = parsed.data;
      // Verify referenced records belong to this tenant before showing the draft.
      const [{ data: cust }, { data: br }] = await Promise.all([
        sb.from("customers").select("id, full_name").eq("tenant_id", t).eq("id", p.customer_id).maybeSingle(),
        sb.from("branches").select("id").eq("tenant_id", t).eq("id", p.branch_id).maybeSingle(),
      ]);
      if (!cust || !br) return { result: { error: "Customer or branch not found in this business. Look them up first." } };
      const proposal: QuotationProposal = { kind: "quotation", ...p, customer_name: cust.full_name, discount: p.discount ?? 0 };
      return { result: { status: "draft_shown_to_user_for_approval", note: "Not saved. Tell the user to review and approve it." }, proposal };
    }
    default:
      return { result: { error: `Unknown tool ${name}` } };
  }
}

export async function runAssistant(ctx: TenantContext, history: { role: "user" | "assistant"; content: string }[]) {
  if (!aiConfigured()) throw new AIError(NOT_CONFIGURED(), 503);
  const system =
    `You are the AI business assistant inside Getrevvenue for "${ctx.tenant.name}", a hall and venue business. ` +
    `You help ${ctx.user.full_name ?? "the user"} (role: ${ctx.role.replace(/_/g, " ")}) with enquiries, leads, quotations, ` +
    `bookings, payments and performance. Today is ${todayIn(ctx.tenant.timezone)} in ${ctx.tenant.timezone}. ` +
    `Currency is ${ctx.tenant.currency}; tax is ${ctx.tenant.tax_label}. ` +
    `Use the tools to answer questions about business data; never invent figures. You can only see this business's data. ` +
    `You cannot create bookings, change records or save quotations. To suggest a quotation, call propose_quotation — ` +
    `the user reviews and approves it before anything is saved. Keep answers concise and use markdown tables for lists. ` +
    UNTRUSTED_NOTE;

  if (AI_PROVIDER === "openrouter") return runAssistantOpenRouter(ctx, system, history);

  const messages: Msg[] = history.map((m) => ({ role: m.role, content: m.content }));
  let proposal: QuotationProposal | undefined;
  const used: string[] = [];

  try {
    for (let turn = 0; turn < 8; turn++) {
      const res = await anthropic().beta.messages.create({
        model: AI_MODEL, max_tokens: 16000, system, tools: TOOLS, messages,
        output_config: { effort: "medium" }, ...FALLBACK,
      });
      if (res.stop_reason === "refusal") return { text: "I can't help with that request.", proposal, used };
      if (res.stop_reason !== "tool_use") {
        const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
        return { text: text || "Done.", proposal, used };
      }
      messages.push({ role: "assistant", content: res.content });
      const calls = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      const results = await Promise.all(calls.map(async (c): Promise<Anthropic.Beta.BetaToolResultBlockParam> => {
        used.push(c.name);
        try {
          const out = await runTool(ctx, c.name, (c.input ?? {}) as Record<string, unknown>);
          if (out.proposal) proposal = out.proposal;
          return { type: "tool_result", tool_use_id: c.id, content: `<data>${JSON.stringify(out.result).slice(0, 60_000)}</data>` };
        } catch (e) {
          return { type: "tool_result", tool_use_id: c.id, is_error: true, content: e instanceof Error ? e.message : "Tool failed" };
        }
      }));
      messages.push({ role: "user", content: results });
    }
    return { text: "I needed too many steps to answer that. Could you narrow the question?", proposal, used };
  } catch (e) {
    throw toAIError(e);
  }
}

/** The same assistant, tools and checks, on an OpenRouter model (OpenAI-style tool calls). */
async function runAssistantOpenRouter(ctx: TenantContext, system: string, history: { role: "user" | "assistant"; content: string }[]) {
  const tools: ORTool[] = TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description ?? "", parameters: t.input_schema } }));
  const messages: ORMessage[] = [{ role: "system", content: system }, ...history.map((m) => ({ role: m.role, content: m.content }))];
  let proposal: QuotationProposal | undefined;
  const used: string[] = [];
  try {
    for (let turn = 0; turn < 8; turn++) {
      const choice = await openRouterChat({ messages, tools, max_tokens: 8000 });
      const calls = choice.message.tool_calls ?? [];
      if (!calls.length) return { text: (choice.message.content ?? "").trim() || "Done.", proposal, used };
      messages.push({ role: "assistant", content: choice.message.content, tool_calls: calls });
      for (const c of calls) {
        used.push(c.function.name);
        let content: string;
        try {
          const args = c.function.arguments ? JSON.parse(c.function.arguments) : {};
          const out = await runTool(ctx, c.function.name, (args ?? {}) as Record<string, unknown>);
          if (out.proposal) proposal = out.proposal;
          content = `<data>${JSON.stringify(out.result).slice(0, 60_000)}</data>`;
        } catch (e) {
          content = `Error: ${e instanceof Error ? e.message : "Tool failed"}`;
        }
        messages.push({ role: "tool", tool_call_id: c.id, content });
      }
    }
    return { text: "I needed too many steps to answer that. Could you narrow the question?", proposal, used };
  } catch (e) {
    throw toAIError(e);
  }
}
