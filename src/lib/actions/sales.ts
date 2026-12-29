"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireTenant } from "@/lib/context";
import { type ActionResult, friendlyError, zodErrors } from "@/lib/action-result";
import { zonedLocalToUtc } from "@/lib/format";

export type AvailabilityRow = {
  hall_id: string; hall_name: string; venue_name: string; branch_id: string; branch_name: string;
  capacity_seated: number; capacity_floating: number; price: number; available: boolean; conflict: string | null;
  /** A combined hall and the halls it is made of ("Hall A + Hall B"). */
  is_combined: boolean; includes: string | null;
};

const SLOT = z.enum(["morning", "evening", "full_day"]);
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");

export async function checkAvailability(input: { date: string; slot: string; branch_id?: string | null; enquiry_id?: string | null }): Promise<ActionResult<AvailabilityRow[]>> {
  const ctx = await requireTenant();
  const parsed = z.object({ date: DATE, slot: SLOT, branch_id: z.uuid().nullish(), enquiry_id: z.uuid().nullish() }).safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { data, error } = await ctx.supabase.rpc("check_hall_availability", {
    p_tenant: ctx.tenant.id, p_date: parsed.data.date, p_slot: parsed.data.slot,
    p_branch: parsed.data.branch_id ?? null, p_ignore_enquiry: parsed.data.enquiry_id ?? null,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  return { ok: true, data: data as AvailabilityRow[] };
}

/** Availability and price of every hall for any time range on a date (named slot or custom hours). */
export async function checkAvailabilityAt(input: { date: string; start_min: number; end_min: number; basis: string; branch_id?: string | null }): Promise<ActionResult<AvailabilityRow[]>> {
  const ctx = await requireTenant();
  const parsed = z.object({
    date: DATE, start_min: z.number().int().min(0).max(1440), end_min: z.number().int().min(0).max(1440),
    basis: z.enum(["half_day", "full_day", "hours"]), branch_id: z.uuid().nullish(),
  }).refine((v) => v.start_min < v.end_min, { message: "Pick a start time before the end time", path: ["end_min"] }).safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { data, error } = await ctx.supabase.rpc("check_hall_availability_at", {
    p_tenant: ctx.tenant.id, p_date: parsed.data.date, p_start: parsed.data.start_min, p_end: parsed.data.end_min,
    p_basis: parsed.data.basis, p_branch: parsed.data.branch_id ?? null,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  return { ok: true, data: data as AvailabilityRow[] };
}

export async function placeHold(input: { hall_id: string; date: string; slot: string; customer_id?: string | null; enquiry_id?: string | null }): Promise<ActionResult> {
  const ctx = await requireTenant();
  const { error } = await ctx.supabase.rpc("place_hold", {
    p_tenant: ctx.tenant.id, p_hall: input.hall_id, p_date: input.date, p_slot: input.slot,
    p_customer: input.customer_id ?? null, p_enquiry: input.enquiry_id ?? null,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/bookings");
  return { ok: true, message: `Hall held for ${ctx.tenant.hold_minutes} minutes` };
}

export async function releaseHold(holdId: string): Promise<ActionResult> {
  const ctx = await requireTenant();
  const { error } = await ctx.supabase.rpc("release_hold", { p_tenant: ctx.tenant.id, p_hold: holdId });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/bookings");
  return { ok: true };
}

// ------------------------------------------------------------ quotations
const item = z.object({
  hall_id: z.uuid().nullish(),
  description: z.string().trim().min(1, "Every line needs a description").max(300),
  quantity: z.coerce.number().positive("Quantity must be positive"),
  unit_price: z.coerce.number().min(0, "Price cannot be negative"),
});
const quotation = z.object({
  customer_id: z.uuid("Select a customer"),
  branch_id: z.uuid("Select a branch"),
  enquiry_id: z.uuid().nullish(),
  lead_id: z.uuid().nullish(),
  event_date: DATE.nullish(),
  slot: SLOT.nullish(),
  discount: z.coerce.number().min(0).default(0),
  valid_until: DATE.nullish(),
  notes: z.string().max(2000).nullish(),
  status: z.enum(["draft", "sent"]).default("draft"),
  ai_generated: z.boolean().default(false),
  items: z.array(item).min(1, "Add at least one line item").max(50),
});

export async function saveQuotation(input: z.input<typeof quotation>): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireTenant();
  const parsed = quotation.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { data, error } = await ctx.supabase.rpc("save_quotation", { p_tenant: ctx.tenant.id, p: parsed.data });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/quotations");
  return { ok: true, data: { id: data as string } };
}

export async function setQuotationStatus(id: string, status: "sent" | "rejected" | "expired"): Promise<ActionResult> {
  const ctx = await requireTenant();
  const { data, error } = await ctx.supabase.from("quotations").update({ status }).eq("id", id).eq("tenant_id", ctx.tenant.id).select("id");
  if (error) return { ok: false, error: friendlyError(error) };
  if (!data?.length) return { ok: false, error: "You do not have permission to update this quotation." };
  revalidatePath(`/quotations/${id}`);
  return { ok: true };
}

// ------------------------------------------------------------ bookings
const booking = z.object({
  customer_id: z.uuid("Select a customer"),
  hall_ids: z.array(z.uuid()).min(1, "Select at least one hall"),
  event_date: DATE,
  // One of: a legacy slot (enquiries/quotations), a named time slot, or any start/end time.
  slot: SLOT.optional(),
  slot_id: z.uuid().optional(),
  start_min: z.number().int().min(0).max(1440).optional(),
  end_min: z.number().int().min(0).max(1440).optional(),
  enquiry_id: z.uuid().nullish(),
  quotation_id: z.uuid().nullish(),
  event_type: z.string().max(60).nullish(),
  guest_count: z.coerce.number().int().min(1, "Enter the number of pax").nullish(),
  discount: z.coerce.number().min(0).optional(),
  notes: z.string().max(2000).nullish(),
  referred_by: z.string().trim().max(200, "200 characters at most").nullish(),
  food_service: z.enum(["buffet", "dine"]).nullish(),
  ac_charge: z.coerce.number().min(0, "Can't be negative").optional(),
  eb_charge: z.coerce.number().min(0, "Can't be negative").optional(),
  order_photo_path: z.string().max(300).nullish(),
  due_days: z.coerce.number().int().min(0).max(365).optional(),
}).refine((b) => b.slot || b.slot_id || (b.start_min != null && b.end_min != null), { message: "Pick a time slot or a start and end time", path: ["slot"] });

/** Confirms the booking and generates its invoice in one database transaction. */
export async function confirmBooking(input: z.input<typeof booking>): Promise<ActionResult<{ booking_id: string; invoice_id: string }>> {
  const ctx = await requireTenant();
  const parsed = booking.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { data, error } = await ctx.supabase.rpc("confirm_booking", { p_tenant: ctx.tenant.id, p: parsed.data });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, data: data as { booking_id: string; invoice_id: string } };
}

export async function cancelBooking(id: string, reason: string): Promise<ActionResult> {
  const ctx = await requireTenant();
  if (reason.trim().length < 3) return { ok: false, error: "Give a reason for the cancellation" };
  const { error } = await ctx.supabase.rpc("cancel_booking", { p_tenant: ctx.tenant.id, p_booking: id, p_reason: reason.trim() });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}

// ------------------------------------------------------------ payments
const payment = z.object({
  invoice_id: z.uuid(),
  amount: z.coerce.number().positive("Amount must be greater than zero"),
  method: z.enum(["cash", "upi", "card", "bank_transfer", "cheque", "other"]),
  reference: z.string().trim().max(100).optional(),
  paid_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, "Pick a payment date and time"),
  notes: z.string().max(500).optional(),
});

export async function recordPayment(input: z.input<typeof payment>): Promise<ActionResult> {
  const ctx = await requireTenant();
  const parsed = payment.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const p = parsed.data;
  const { error } = await ctx.supabase.rpc("record_payment", {
    p_tenant: ctx.tenant.id, p_invoice: p.invoice_id, p_amount: p.amount, p_method: p.method,
    p_reference: p.reference ?? null, p_paid_at: zonedLocalToUtc(p.paid_at, ctx.tenant.timezone), p_notes: p.notes ?? null,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: "Payment recorded" };
}
