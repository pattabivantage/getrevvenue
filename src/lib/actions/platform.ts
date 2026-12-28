"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/context";
import { createAdminClient } from "@/lib/supabase/server";
import { phoneField, placeholderEmailFor } from "@/lib/phone";
import { type ActionResult, friendlyError, zodErrors } from "@/lib/action-result";

export async function setTenantStatus(tenantId: string, status: "active" | "suspended"): Promise<ActionResult> {
  const ctx = await getContext();
  if (!ctx?.user.is_super_admin) return { ok: false, error: "Super admin only" };
  const { data, error } = await ctx.supabase.from("tenants").update({ status }).eq("id", tenantId).select("id");
  if (error) return { ok: false, error: friendlyError(error) };
  if (!data?.length) return { ok: false, error: "Tenant not found" };
  revalidatePath("/admin");
  return { ok: true, message: status === "active" ? "Tenant reactivated" : "Tenant suspended" };
}

const optional = z.string().trim().max(300).optional().transform((v) => (v ? v : null));

const business = z.object({
  name: z.string().trim().min(2, "Business name is required").max(120),
  legal_name: optional,
  tax_id: optional,
  currency: z.string().regex(/^[A-Z]{3}$/, "Pick a currency"),
  timezone: z.string().min(3),
  locale: z.string().min(2),
  tax_label: z.string().trim().min(1).max(20),
  tax_components: z.array(z.object({ name: z.string().trim().min(1).max(20), rate: z.coerce.number().min(0).max(100) })).max(5),
  owner_name: z.string().trim().min(2, "Enter the owner's name").max(100),
  owner_phone: phoneField,
  owner_password: z.string().optional(),
});

/**
 * Platform admin only: creates a business and its owner. If the owner's mobile already has a
 * login it is reused (the password is ignored); otherwise a login is created with the temporary password.
 */
export async function createBusiness(input: z.input<typeof business>): Promise<ActionResult<{ tenantId: string }>> {
  const ctx = await getContext();
  if (!ctx?.user.is_super_admin) return { ok: false, error: "Only the platform administrator can create a business." };
  const parsed = business.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const p = parsed.data;

  const { data: existing, error: lookupError } = await ctx.supabase.rpc("platform_find_user_by_phone", { p_phone: p.owner_phone });
  if (lookupError) return { ok: false, error: friendlyError(lookupError) };
  let ownerId = existing as string | null;
  if (!ownerId) {
    if (!p.owner_password || p.owner_password.length < 8) {
      return { ok: false, error: "Set a temporary password of at least 8 characters", fieldErrors: { owner_password: "At least 8 characters" } };
    }
    const { data, error } = await createAdminClient().auth.admin.createUser({
      email: placeholderEmailFor(p.owner_phone), password: p.owner_password, email_confirm: true,
      user_metadata: { full_name: p.owner_name, phone: p.owner_phone },
    });
    if (error) return { ok: false, error: error.message };
    ownerId = data.user!.id;
  }

  const { data, error } = await ctx.supabase.rpc("create_tenant", {
    p_owner: ownerId, p_name: p.name, p_currency: p.currency, p_timezone: p.timezone, p_locale: p.locale,
    p_tax_label: p.tax_label, p_tax_components: p.tax_components, p_legal_name: p.legal_name, p_tax_id: p.tax_id,
  });
  if (error) {
    if (!existing) await createAdminClient().auth.admin.deleteUser(ownerId); // don't leave a login with no business
    return { ok: false, error: friendlyError(error) };
  }
  revalidatePath("/admin");
  return {
    ok: true, data: { tenantId: data as string },
    message: existing ? `${p.name} created. Its owner already had a login and can sign in with it.` : `${p.name} created. Share the mobile number and temporary password with the owner.`,
  };
}
