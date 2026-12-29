"use server";
import { z } from "zod";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { adminEmailFor, phoneField } from "@/lib/phone";
import { getContext, TENANT_COOKIE, BRANCH_COOKIE } from "@/lib/context";
import { type ActionResult, zodErrors } from "@/lib/action-result";

const credentials = z.object({
  phone: phoneField,
  password: z.string().min(8, "Password must be at least 8 characters"),
});

const WRONG = "Mobile number or password is incorrect.";

export async function signIn(input: { phone: string; password: string }): Promise<ActionResult> {
  const parsed = credentials.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  // Find the account's login address from its mobile number (service role: the visitor is not signed in yet).
  const { data: user } = await createAdminClient().from("users").select("email").eq("phone", parsed.data.phone).maybeSingle();
  if (!user) return { ok: false, error: WRONG };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: user.email, password: parsed.data.password });
  if (error) return { ok: false, error: error.message === "Invalid login credentials" ? WRONG : error.message };
  const jar = await cookies();
  jar.delete(TENANT_COOKIE);
  jar.delete(BRANCH_COOKIE);
  return { ok: true };
}

const adminCredentials = z.object({
  username: z.string().trim().min(1, "Enter the username").max(64).regex(/^[a-zA-Z0-9._-]+$/, "Letters, numbers, dot, dash or underscore only"),
  password: z.string().min(1, "Enter the password"),
});
const ADMIN_WRONG = "Username or password is incorrect.";

/** Platform admin sign-in at /admin/login. Only accounts flagged as super admin are let in. */
export async function adminSignIn(input: { username: string; password: string }): Promise<ActionResult> {
  const parsed = adminCredentials.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: adminEmailFor(parsed.data.username), password: parsed.data.password });
  if (error) return { ok: false, error: error.message === "Invalid login credentials" ? ADMIN_WRONG : error.message };
  const { data: profile } = await supabase.from("users").select("is_super_admin").eq("id", data.user.id).single();
  if (!profile?.is_super_admin) {
    await supabase.auth.signOut();
    return { ok: false, error: ADMIN_WRONG };
  }
  const jar = await cookies();
  jar.delete(TENANT_COOKIE);
  jar.delete(BRANCH_COOKIE);
  return { ok: true };
}

export async function adminSignOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const jar = await cookies();
  jar.delete(TENANT_COOKIE);
  jar.delete(BRANCH_COOKIE);
  redirect("/login");
}

export async function switchTenant(tenantId: string): Promise<ActionResult> {
  const ctx = await getContext();
  if (!ctx) return { ok: false, error: "Not signed in" };
  if (!ctx.memberships.some((m) => m.tenant_id === tenantId)) return { ok: false, error: "You are not a member of that business" };
  const jar = await cookies();
  jar.set(TENANT_COOKIE, tenantId, { httpOnly: true, sameSite: "lax", path: "/" });
  jar.delete(BRANCH_COOKIE);
  return { ok: true };
}

export async function switchBranch(branchId: string | null): Promise<ActionResult> {
  const ctx = await getContext();
  if (!ctx?.tenant) return { ok: false, error: "No active business" };
  const jar = await cookies();
  if (!branchId) jar.delete(BRANCH_COOKIE);
  else if (ctx.branches.some((b) => b.id === branchId)) jar.set(BRANCH_COOKIE, branchId, { httpOnly: true, sameSite: "lax", path: "/" });
  else return { ok: false, error: "Unknown branch" };
  return { ok: true };
}
