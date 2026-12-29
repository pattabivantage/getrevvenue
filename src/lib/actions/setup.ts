"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireTenant } from "@/lib/context";
import { type ActionResult, friendlyError, zodErrors } from "@/lib/action-result";

const optional = z.string().trim().max(300).optional().transform((v) => (v ? v : null));
const taxComponents = z.array(z.object({ name: z.string().trim().min(1).max(20), rate: z.coerce.number().min(0).max(100) })).max(5);

// ------------------------------------------------------------ onboarding
// Businesses are created by the platform admin (see actions/platform.ts); the owner finishes setup here.
export async function completeOnboarding(): Promise<ActionResult> {
  const ctx = await requireTenant();
  const { error } = await ctx.supabase.from("tenants").update({ onboarding_completed: true }).eq("id", ctx.tenant.id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}

// ------------------------------------------------------------ branches
const branch = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, "Branch name is required").max(80),
  code: optional, city: optional, state: optional, country: optional, address: optional, phone: optional,
  email: z.union([z.email("Enter a valid email"), z.literal("")]).optional().transform((v) => v || null),
  is_active: z.boolean().default(true),
});

export async function saveBranch(input: z.input<typeof branch>): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireTenant();
  const parsed = branch.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { id, ...row } = parsed.data;
  const q = id
    ? ctx.supabase.from("branches").update(row).eq("id", id).eq("tenant_id", ctx.tenant.id).select("id").single()
    : ctx.supabase.from("branches").insert({ ...row, tenant_id: ctx.tenant.id }).select("id").single();
  const { data, error } = await q;
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, data: { id: data.id } };
}

// ------------------------------------------------------------ venues
const VENUE_TYPES = ["marriage_hall", "wedding_venue", "convention_centre", "banquet_hall", "function_hall", "party_hall", "event_space"] as const;
const venue = z.object({
  id: z.uuid().optional(),
  branch_id: z.uuid("Select a branch"),
  name: z.string().trim().min(2, "Venue name is required").max(100),
  venue_type: z.enum(VENUE_TYPES),
  address: optional, description: optional,
  is_active: z.boolean().default(true),
});

export async function saveVenue(input: z.input<typeof venue>): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireTenant();
  const parsed = venue.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { id, ...row } = parsed.data;
  const q = id
    ? ctx.supabase.from("venues").update(row).eq("id", id).eq("tenant_id", ctx.tenant.id).select("id").single()
    : ctx.supabase.from("venues").insert({ ...row, tenant_id: ctx.tenant.id }).select("id").single();
  const { data, error } = await q;
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/venues");
  return { ok: true, data: { id: data.id } };
}

// ------------------------------------------------------------ halls
// Hour bands: price for bookings of up to N hours (custom times). See hall_price() in the database.
const priceBands = z.array(z.object({
  hours: z.coerce.number().min(0.5, "Hours must be at least 0.5").max(24, "Up to 24 hours"),
  price: z.coerce.number().min(0, "Price cannot be negative"),
})).max(12).default([]).transform((b) => [...b].sort((x, y) => x.hours - y.hours));
const hall = z.object({
  id: z.uuid().optional(),
  venue_id: z.uuid("Select a venue"),
  name: z.string().trim().min(2, "Hall name is required").max(100),
  hall_type: z.string().trim().min(2).max(40),
  capacity_seated: z.coerce.number().int().min(0).max(100000),
  capacity_floating: z.coerce.number().int().min(0).max(100000),
  price_full_day: z.coerce.number().min(0, "Price cannot be negative"),
  price_half_day: z.coerce.number().min(0, "Price cannot be negative"),
  amenities: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
  price_bands: priceBands,
  is_active: z.boolean().default(true),
});

export async function saveHall(input: z.input<typeof hall>): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireTenant();
  const parsed = hall.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { id, ...row } = parsed.data;
  // branch_id is derived from the venue by a database trigger.
  const payload = { ...row, branch_id: "00000000-0000-0000-0000-000000000000" };
  const q = id
    ? ctx.supabase.from("halls").update(row).eq("id", id).eq("tenant_id", ctx.tenant.id).select("id").single()
    : ctx.supabase.from("halls").insert({ ...payload, tenant_id: ctx.tenant.id }).select("id").single();
  const { data, error } = await q;
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/halls");
  return { ok: true, data: { id: data.id } };
}

// ------------------------------------------------------------ combined halls
// Two or more halls of one venue sold together (e.g. a partition removed). Bookings of a
// combined hall reserve each of its halls, so they can never be double-booked.
const combinedHall = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, "Hall name is required").max(100),
  component_ids: z.array(z.uuid()).min(2, "Pick at least two halls to combine").max(20),
  capacity_seated: z.coerce.number().int().min(0).max(100000),
  capacity_floating: z.coerce.number().int().min(0).max(100000),
  price_full_day: z.coerce.number().min(0, "Price cannot be negative"),
  price_half_day: z.coerce.number().min(0, "Price cannot be negative"),
  amenities: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
  price_bands: priceBands,
  is_active: z.boolean().default(true),
});

export async function saveCombinedHall(input: z.input<typeof combinedHall>): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireTenant();
  const parsed = combinedHall.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { price_bands, ...rest } = parsed.data;
  const { data, error } = await ctx.supabase.rpc("save_combined_hall", { p_tenant: ctx.tenant.id, p: rest });
  if (error) return { ok: false, error: friendlyError(error) };
  const bandsSaved = await ctx.supabase.from("halls").update({ price_bands }).eq("id", data as string).eq("tenant_id", ctx.tenant.id);
  if (bandsSaved.error) return { ok: false, error: friendlyError(bandsSaved.error) };
  revalidatePath("/halls");
  revalidatePath("/bookings");
  return { ok: true, data: { id: data as string } };
}

// ------------------------------------------------------------ time slots
const timeSlots = z.array(z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Every slot needs a name").max(40),
  start_min: z.coerce.number().int().min(0).max(1425),
  end_min: z.coerce.number().int().min(15).max(1440),
  price_basis: z.enum(["half_day", "full_day", "hours"]),
  is_active: z.boolean().default(true),
}).refine((s) => s.start_min < s.end_min, { message: "Each slot must start before it ends", path: ["name"] })).min(1).max(20);

export async function saveTimeSlots(input: z.input<typeof timeSlots>): Promise<ActionResult> {
  const ctx = await requireTenant();
  const parsed = timeSlots.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { error } = await ctx.supabase.rpc("save_time_slots", { p_tenant: ctx.tenant.id, p: parsed.data });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/settings");
  revalidatePath("/bookings/new");
  return { ok: true, message: "Time slots saved" };
}

// ------------------------------------------------------------ settings
const settings = z.object({
  name: z.string().trim().min(2).max(120),
  currency: z.string().regex(/^[A-Z]{3}$/, "Pick a currency"),
  timezone: z.string().min(3),
  locale: z.string().min(2),
  tax_label: z.string().trim().min(1).max(20),
  tax_registration_no: optional,
  tax_components: taxComponents,
  tax_enabled: z.boolean(),
  prices_include_tax: z.boolean(),
  invoice_prefix: z.string().trim().regex(/^[A-Z0-9]{1,8}$/, "Use up to 8 letters/digits"),
  quotation_prefix: z.string().trim().regex(/^[A-Z0-9]{1,8}$/, "Use up to 8 letters/digits"),
  booking_prefix: z.string().trim().regex(/^[A-Z0-9]{1,8}$/, "Use up to 8 letters/digits"),
  hold_minutes: z.coerce.number().int().min(5).max(10080),
  booking_buffer_minutes: z.coerce.number().int().min(0, "Cannot be negative").max(720, "Up to 12 hours"),
  half_day_hours: z.coerce.number().min(0.5).max(24),
});

export async function saveSettings(input: z.input<typeof settings>): Promise<ActionResult> {
  const ctx = await requireTenant();
  const parsed = settings.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  if (!Intl.supportedValuesOf("timeZone").includes(parsed.data.timezone) && parsed.data.timezone !== "UTC")
    return { ok: false, error: "Unknown timezone" };
  const { data, error } = await ctx.supabase.from("tenants").update(parsed.data).eq("id", ctx.tenant.id).select("id");
  if (error) return { ok: false, error: friendlyError(error) };
  if (!data?.length) return { ok: false, error: "Only owners and admins can change business settings." };
  revalidatePath("/", "layout");
  return { ok: true, message: "Settings saved" };
}
