"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireTenant } from "@/lib/context";
import { type ActionResult, friendlyError, zodErrors } from "@/lib/action-result";

const optional = z.string().trim().max(1000).optional().transform((v) => (v ? v : null));
const mobile = z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a valid mobile number (7–20 digits)");

// ------------------------------------------------------------ customers
const customer = z.object({
  id: z.uuid().optional(),
  full_name: z.string().trim().min(2, "Name is required").max(120),
  mobile,
  alt_mobile: z.union([mobile, z.literal("")]).optional().transform((v) => v || null),
  address: z.string().trim().min(3, "Address is required").max(500),
  email: z.union([z.email("Enter a valid email"), z.literal("")]).optional().transform((v) => v || null),
  city: optional,
  notes: optional,
});

export async function saveCustomer(input: z.input<typeof customer>): Promise<ActionResult<{ id: string; full_name: string }>> {
  const ctx = await requireTenant();
  const parsed = customer.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { id, ...row } = parsed.data;
  if (row.alt_mobile && row.alt_mobile.replace(/\D/g, "") === row.mobile.replace(/\D/g, "")) {
    return { ok: false, error: "The alternate mobile is the same as the main one", fieldErrors: { alt_mobile: "Same as mobile" } };
  }
  const q = id
    ? ctx.supabase.from("customers").update(row).eq("id", id).eq("tenant_id", ctx.tenant.id).select("id, full_name").single()
    : ctx.supabase.from("customers").insert({ ...row, tenant_id: ctx.tenant.id, created_by: ctx.user.id }).select("id, full_name").single();
  const { data, error } = await q;
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/customers");
  return { ok: true, data };
}

export async function findCustomerByMobile(mobileNo: string) {
  const ctx = await requireTenant();
  const digits = mobileNo.replace(/\D/g, "").slice(-10);
  if (digits.length < 6) return null;
  // Matches the main or the alternate mobile.
  const { data } = await ctx.supabase.from("customers").select("id, full_name, mobile, alt_mobile, address")
    .eq("tenant_id", ctx.tenant.id).or(`mobile.ilike.%${digits.slice(-6)}%,alt_mobile.ilike.%${digits.slice(-6)}%`).limit(10);
  const same = (v: string | null) => !!v && v.replace(/\D/g, "").endsWith(digits);
  return (data ?? []).find((c) => same(c.mobile)) ?? (data ?? []).find((c) => same(c.alt_mobile)) ?? null;
}

/** Records an alternate mobile on an existing customer (e.g. one written on a paper order). */
export async function setCustomerAltMobile(id: string, altMobile: string): Promise<ActionResult> {
  const ctx = await requireTenant();
  const parsed = z.object({ id: z.uuid(), alt_mobile: mobile }).safeParse({ id, alt_mobile: altMobile });
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { data, error } = await ctx.supabase.from("customers").update({ alt_mobile: parsed.data.alt_mobile })
    .eq("id", id).eq("tenant_id", ctx.tenant.id).select("id");
  if (error) return { ok: false, error: friendlyError(error) };
  if (!data?.length) return { ok: false, error: "You can't update this customer." };
  return { ok: true };
}

// ------------------------------------------------------------ leads
const LEAD_STATUS = ["new", "contacted", "qualified", "proposal", "negotiation", "won", "lost"] as const;
const lead = z.object({
  id: z.uuid().optional(),
  customer_id: z.uuid("Select a customer"),
  branch_id: z.uuid().optional().nullable(),
  title: z.string().trim().min(2, "Title is required").max(150),
  source: z.enum(["walk_in", "phone", "website", "whatsapp", "referral", "instagram", "facebook", "other"]),
  status: z.enum(LEAD_STATUS).default("new"),
  priority: z.enum(["low", "medium", "high"]),
  event_type: optional,
  event_date: z.string().optional().transform((v) => v || null),
  guest_count: z.coerce.number().int().min(0).max(100000).optional().nullable(),
  estimated_value: z.coerce.number().min(0).optional().nullable(),
  next_follow_up: z.string().optional().transform((v) => v || null),
  assigned_to: z.uuid().optional().nullable(),
});

export async function saveLead(input: z.input<typeof lead>): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireTenant();
  const parsed = lead.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { id, ...row } = parsed.data;
  const q = id
    ? ctx.supabase.from("leads").update(row).eq("id", id).eq("tenant_id", ctx.tenant.id).select("id").single()
    : ctx.supabase.from("leads").insert({ ...row, tenant_id: ctx.tenant.id, created_by: ctx.user.id, assigned_to: row.assigned_to ?? ctx.user.id }).select("id").single();
  const { data, error } = await q;
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/leads");
  return { ok: true, data };
}

export async function moveLead(id: string, status: (typeof LEAD_STATUS)[number], lostReason?: string): Promise<ActionResult> {
  const ctx = await requireTenant();
  if (!LEAD_STATUS.includes(status)) return { ok: false, error: "Unknown status" };
  const { data, error } = await ctx.supabase.from("leads")
    .update({ status, lost_reason: status === "lost" ? lostReason ?? null : null })
    .eq("id", id).eq("tenant_id", ctx.tenant.id).select("id");
  if (error) return { ok: false, error: friendlyError(error) };
  if (!data?.length) return { ok: false, error: "You do not have permission to update this lead." };
  await ctx.supabase.from("lead_activities").insert({ tenant_id: ctx.tenant.id, lead_id: id, type: "status_change",
    content: `Moved to ${status.replace("_", " ")}${lostReason ? ` – ${lostReason}` : ""}`, created_by: ctx.user.id });
  revalidatePath("/leads");
  return { ok: true };
}

const activity = z.object({
  lead_id: z.uuid(),
  type: z.enum(["note", "call", "whatsapp", "email", "meeting", "ai"]),
  content: z.string().trim().min(2, "Write something").max(4000),
});

export async function addLeadActivity(input: z.input<typeof activity>): Promise<ActionResult> {
  const ctx = await requireTenant();
  const parsed = activity.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { error } = await ctx.supabase.from("lead_activities").insert({ ...parsed.data, tenant_id: ctx.tenant.id, created_by: ctx.user.id });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/leads/${parsed.data.lead_id}`);
  return { ok: true };
}

// ------------------------------------------------------------ enquiries
const enquiry = z.object({
  customer_id: z.uuid("Select or create a customer"),
  branch_id: z.uuid("Select a branch"),
  hall_id: z.uuid("Select a hall"),
  event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick an event date"),
  slot: z.enum(["morning", "evening", "full_day"]),
  event_type: z.string().trim().min(2, "Event type is required").max(60),
  guest_count: z.coerce.number().int().min(1, "Guests must be at least 1").max(100000).optional().nullable(),
  budget: z.coerce.number().min(0).optional().nullable(),
  message: optional,
  create_lead: z.boolean().default(true),
  ai_extracted: z.record(z.string(), z.unknown()).optional().nullable(),
});

export async function createEnquiry(input: z.input<typeof enquiry>): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireTenant();
  const parsed = enquiry.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { create_lead, ...e } = parsed.data;

  let lead_id: string | null = null;
  if (create_lead) {
    const { data: cust } = await ctx.supabase.from("customers").select("full_name").eq("id", e.customer_id).single();
    const { data: l, error: le } = await ctx.supabase.from("leads").insert({
      tenant_id: ctx.tenant.id, customer_id: e.customer_id, branch_id: e.branch_id,
      title: `${e.event_type} – ${cust?.full_name ?? "Customer"}`, source: "walk_in", status: "contacted", priority: "medium",
      event_type: e.event_type, event_date: e.event_date, guest_count: e.guest_count ?? null, estimated_value: e.budget ?? null,
      assigned_to: ctx.user.id, created_by: ctx.user.id,
    }).select("id").single();
    if (le) return { ok: false, error: friendlyError(le) };
    lead_id = l.id;
  }
  const { data, error } = await ctx.supabase.from("enquiries").insert({
    ...e, lead_id, tenant_id: ctx.tenant.id, assigned_to: ctx.user.id, created_by: ctx.user.id,
  }).select("id").single();
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/enquiries");
  revalidatePath("/dashboard");
  return { ok: true, data };
}

export async function setEnquiryStatus(id: string, status: "open" | "lost" | "cancelled"): Promise<ActionResult> {
  const ctx = await requireTenant();
  const { data, error } = await ctx.supabase.from("enquiries").update({ status }).eq("id", id).eq("tenant_id", ctx.tenant.id).select("lead_id");
  if (error) return { ok: false, error: friendlyError(error) };
  if (!data?.length) return { ok: false, error: "You do not have permission to update this enquiry." };
  if (status === "lost" && data[0].lead_id) await ctx.supabase.from("leads").update({ status: "lost" }).eq("id", data[0].lead_id);
  revalidatePath(`/enquiries/${id}`);
  return { ok: true };
}
