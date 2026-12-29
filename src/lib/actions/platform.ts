"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/context";
import { createAdminClient } from "@/lib/supabase/server";
import { PHONE_LOGIN_DOMAIN, phoneField, placeholderEmailFor } from "@/lib/phone";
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

// ------------------------------------------------------------ edit a business and its owner

export type BusinessDetails = {
  id: string; name: string; legal_name: string | null; tax_registration_no: string | null;
  currency: string; timezone: string; locale: string; plan: string; has_invoices: boolean;
  owners: { user_id: string; full_name: string | null; phone: string | null; email: string; status: string }[];
};

/** Platform admin: a business's editable details and its owners. */
export async function getBusiness(tenantId: string): Promise<ActionResult<BusinessDetails>> {
  const ctx = await getContext();
  if (!ctx?.user.is_super_admin) return { ok: false, error: "Super admin only" };
  if (!z.uuid().safeParse(tenantId).success) return { ok: false, error: "Invalid business" };
  const { data, error } = await ctx.supabase.rpc("platform_business", { p_tenant: tenantId });
  if (error) return { ok: false, error: friendlyError(error) };
  if (!data) return { ok: false, error: "Business not found" };
  return { ok: true, data: data as BusinessDetails };
}

const businessEdit = z.object({
  tenant_id: z.uuid(),
  name: z.string().trim().min(2, "Business name is required").max(120),
  legal_name: optional,
  tax_registration_no: optional,
  currency: z.string().regex(/^[A-Z]{3}$/, "Pick a currency"),
  timezone: z.string().min(3),
  locale: z.string().min(2),
  plan: z.enum(["trial", "single", "growth", "enterprise"]),
});

/** Platform admin: saves a business's details (the database re-checks every rule). */
export async function updateBusiness(input: z.input<typeof businessEdit>): Promise<ActionResult> {
  const ctx = await getContext();
  if (!ctx?.user.is_super_admin) return { ok: false, error: "Super admin only" };
  const parsed = businessEdit.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { tenant_id, ...p } = parsed.data;
  const { error } = await ctx.supabase.rpc("platform_update_business", { p_tenant: tenant_id, p });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/admin");
  return { ok: true, message: "Business updated" };
}

const ownerEdit = z.object({
  tenant_id: z.uuid(),
  user_id: z.uuid(),
  full_name: z.string().trim().min(2, "Enter the owner's name").max(100),
  phone: phoneField,
});

/**
 * Platform admin: changes a business owner's name and mobile number. The mobile is their sign-in,
 * so a changed number also moves their internal login address; their password stays the same.
 */
export async function updateOwner(input: z.input<typeof ownerEdit>): Promise<ActionResult> {
  const ctx = await getContext();
  if (!ctx?.user.is_super_admin) return { ok: false, error: "Super admin only" };
  const parsed = ownerEdit.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const o = parsed.data;

  // Only owners of this business can be edited here (checked under the admin's own session).
  const biz = await getBusiness(o.tenant_id);
  if (!biz.ok) return biz;
  if (!biz.data!.owners.some((x) => x.user_id === o.user_id)) return { ok: false, error: "That person is not an owner of this business." };

  const admin = createAdminClient();
  const { data: current, error: readError } = await admin.from("users").select("email, phone, is_super_admin").eq("id", o.user_id).single();
  if (readError || !current) return { ok: false, error: "Owner account not found" };
  if (current.is_super_admin) return { ok: false, error: "A platform admin account can't be edited here." };

  const phoneChanged = current.phone !== o.phone;
  let email = current.email as string;
  if (phoneChanged) {
    const { data: taken } = await admin.from("users").select("id").eq("phone", o.phone).neq("id", o.user_id).maybeSingle();
    if (taken) return { ok: false, error: "That mobile number already belongs to another login.", fieldErrors: { phone: "Already in use" } };
    if (email.endsWith(`@${PHONE_LOGIN_DOMAIN}`)) email = placeholderEmailFor(o.phone);
  }
  const { error: authError } = await admin.auth.admin.updateUserById(o.user_id, {
    ...(email !== current.email ? { email, email_confirm: true } : {}),
    user_metadata: { full_name: o.full_name, phone: o.phone },
  });
  if (authError) return { ok: false, error: authError.message };
  const { error } = await admin.from("users").update({ full_name: o.full_name, phone: o.phone, email }).eq("id", o.user_id);
  if (error) {
    // Keep the login address in step with the profile row, which sign-in reads.
    if (email !== current.email) await admin.auth.admin.updateUserById(o.user_id, { email: current.email, email_confirm: true });
    return { ok: false, error: error.code === "23505" ? "That mobile number already belongs to another login." : friendlyError(error) };
  }
  revalidatePath("/admin");
  return { ok: true, message: phoneChanged ? "Owner updated. They now sign in with the new mobile number and the same password." : "Owner updated" };
}
