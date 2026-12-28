"use server";
import { revalidatePath } from "next/cache";
import { requireTenant } from "@/lib/context";
import { saveQuotation } from "./sales";
import type { QuotationProposal } from "@/lib/ai/assistant";
import { type ActionResult } from "@/lib/action-result";

/** Human approval of an AI-drafted quotation. Nothing is saved until this runs. */
export async function approveProposal(messageId: string): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireTenant();
  // Claim the proposal atomically so a double click can't create two quotations.
  const { data: claimed } = await ctx.supabase.from("ai_messages").update({ proposal_status: "approved" })
    .eq("id", messageId).eq("tenant_id", ctx.tenant.id).eq("proposal_status", "pending").not("proposal", "is", null)
    .select("proposal").maybeSingle();
  if (!claimed) return { ok: false, error: "This proposal was not found or has already been handled" };
  const p = claimed.proposal as QuotationProposal;
  const res = await saveQuotation({
    customer_id: p.customer_id, branch_id: p.branch_id, enquiry_id: p.enquiry_id ?? null, event_date: p.event_date ?? null,
    slot: p.slot ?? null, discount: p.discount ?? 0, notes: p.notes ?? null, items: p.items, status: "draft", ai_generated: true,
  });
  if (!res.ok) {
    await ctx.supabase.from("ai_messages").update({ proposal_status: "pending" }).eq("id", messageId);
    return res;
  }
  revalidatePath("/assistant");
  return res;
}

export async function rejectProposal(messageId: string): Promise<ActionResult> {
  const ctx = await requireTenant();
  const { error } = await ctx.supabase.from("ai_messages").update({ proposal_status: "rejected" })
    .eq("id", messageId).eq("tenant_id", ctx.tenant.id).eq("proposal_status", "pending");
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
