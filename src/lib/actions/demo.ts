"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getContext } from "@/lib/context";
import { phoneField } from "@/lib/phone";
import { type ActionResult, friendlyError, zodErrors } from "@/lib/action-result";

const optional = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));

const demo = z.object({
  full_name: z.string().trim().min(2, "Enter your name").max(100),
  business_name: z.string().trim().min(2, "Enter your venue or business name").max(120),
  phone: phoneField,
  email: z.union([z.literal(""), z.email("Enter a valid email or leave it blank")]).optional().transform((v) => v || null),
  city: optional(80),
  venues: z.enum(["", "1", "2-3", "4-10", "10+"]).optional().transform((v) => v || null),
  message: optional(2000),
  source: optional(100),
  /** Honeypot: hidden from people, filled in by bots. */
  website: z.string().optional(),
});

/** Public "Book a demo" form. Anyone may submit; the database validates and rate-limits. */
export async function submitDemoRequest(input: z.input<typeof demo>): Promise<ActionResult> {
  const parsed = demo.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { website, ...p } = parsed.data;
  if (website) return { ok: true }; // quietly drop bot submissions
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_demo_request", { p });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/admin");
  return { ok: true };
}

/** Platform admin: move a demo request along (new → contacted → closed). */
export async function setDemoRequestStatus(id: string, status: "new" | "contacted" | "closed"): Promise<ActionResult> {
  const ctx = await getContext();
  if (!ctx?.user.is_super_admin) return { ok: false, error: "Only the platform administrator can do that." };
  if (!z.uuid().safeParse(id).success || !["new", "contacted", "closed"].includes(status)) return { ok: false, error: "Invalid request" };
  const { data, error } = await ctx.supabase.from("demo_requests").update({ status }).eq("id", id).select("id");
  if (error) return { ok: false, error: friendlyError(error) };
  if (!data?.length) return { ok: false, error: "Request not found" };
  revalidatePath("/admin");
  return { ok: true, message: "Updated" };
}
