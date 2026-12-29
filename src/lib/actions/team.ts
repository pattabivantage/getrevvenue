"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { DEMO_LOCKED, requireTenant } from "@/lib/context";
import { createAdminClient } from "@/lib/supabase/server";
import { can, type Role } from "@/lib/permissions";
import { type ActionResult, friendlyError, zodErrors } from "@/lib/action-result";
import { phoneField, placeholderEmailFor } from "@/lib/phone";

const ROLES = ["business_owner", "business_admin", "branch_manager", "sales_manager", "sales_executive", "accountant", "staff"] as const;

const member = z.object({
  phone: phoneField,
  full_name: z.string().trim().min(2, "Enter a name").max(100),
  role_key: z.enum(ROLES),
  branch_id: z.uuid().nullish(),
  password: z.string().min(8, "Temporary password must be at least 8 characters"),
});

/**
 * Adds a team member. The caller's role is checked first; the service role is used
 * only to create the Auth login, and the membership itself is inserted under the
 * caller's RLS session (so the database re-checks the permission).
 */
export async function addMember(input: z.input<typeof member>): Promise<ActionResult> {
  const ctx = await requireTenant();
  if (ctx.tenant.is_demo) return { ok: false, error: DEMO_LOCKED };
  if (!can(ctx.role, "admin")) return { ok: false, error: "Only owners and admins can add team members." };
  const parsed = member.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const m = parsed.data;
  if (m.role_key === "business_owner" && ctx.role !== "business_owner") return { ok: false, error: "Only an owner can add another owner." };

  let userId: string | null = null;
  const { data: existing } = await ctx.supabase.rpc("find_user_id_by_phone", { p_phone: m.phone });
  if (existing) userId = existing as string;
  else {
    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.createUser({
      email: placeholderEmailFor(m.phone), password: m.password, email_confirm: true, user_metadata: { full_name: m.full_name, phone: m.phone },
    });
    if (error) return { ok: false, error: error.message };
    userId = data.user!.id;
  }
  const { error } = await ctx.supabase.from("tenant_memberships").insert({
    tenant_id: ctx.tenant.id, user_id: userId, role_key: m.role_key, branch_id: m.branch_id ?? null,
  });
  if (error) return { ok: false, error: error.code === "23505" ? "This person is already a member." : friendlyError(error) };
  revalidatePath("/settings/users");
  return { ok: true, message: existing ? "Existing user added to your business" : "Team member created" };
}

export async function updateMember(input: { id: string; role_key: Role; branch_id?: string | null; status: "active" | "suspended" }): Promise<ActionResult> {
  const ctx = await requireTenant();
  if (ctx.tenant.is_demo) return { ok: false, error: DEMO_LOCKED };
  const parsed = z.object({ id: z.uuid(), role_key: z.enum(ROLES), branch_id: z.uuid().nullish(), status: z.enum(["active", "suspended"]) }).safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { id, ...row } = parsed.data;
  const { data, error } = await ctx.supabase.from("tenant_memberships").update({ ...row, branch_id: row.branch_id ?? null })
    .eq("id", id).eq("tenant_id", ctx.tenant.id).select("id");
  if (error) return { ok: false, error: friendlyError(error) };
  if (!data?.length) return { ok: false, error: "Only owners and admins can change roles." };
  revalidatePath("/settings/users");
  return { ok: true, message: "Member updated" };
}

export async function removeMember(id: string): Promise<ActionResult> {
  const ctx = await requireTenant();
  if (ctx.tenant.is_demo) return { ok: false, error: DEMO_LOCKED };
  const { data, error } = await ctx.supabase.from("tenant_memberships").delete().eq("id", id).eq("tenant_id", ctx.tenant.id).select("id");
  if (error) return { ok: false, error: friendlyError(error) };
  if (!data?.length) return { ok: false, error: "Only owners and admins can remove members." };
  revalidatePath("/settings/users");
  return { ok: true, message: "Member removed" };
}
