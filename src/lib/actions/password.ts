"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { DEMO_LOCKED, getContext } from "@/lib/context";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { phoneField } from "@/lib/phone";
import { type ActionResult, friendlyError, zodErrors } from "@/lib/action-result";

const newPassword = z.string().min(8, "At least 8 characters").max(72, "At most 72 characters");

const change = z.object({
  current: z.string().min(1, "Enter your current password"),
  next: newPassword,
  confirm: z.string(),
}).refine((v) => v.next === v.confirm, { path: ["confirm"], message: "The passwords don't match" })
  .refine((v) => v.next !== v.current, { path: ["next"], message: "Choose a password different from the current one" });

/** Any signed-in user changes their own password, after re-entering the current one. */
export async function changePassword(input: z.input<typeof change>): Promise<ActionResult> {
  const ctx = await getContext();
  if (!ctx) return { ok: false, error: "Not signed in" };
  if (ctx.tenant?.is_demo) return { ok: false, error: DEMO_LOCKED };
  const parsed = change.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);

  // Check the current password on a throwaway client, so the browser's session is untouched.
  const probe = createPlainClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { error: wrong } = await probe.auth.signInWithPassword({ email: ctx.user.email, password: parsed.data.current });
  if (wrong) return { ok: false, error: "Current password is incorrect", fieldErrors: { current: "Incorrect" } };
  await probe.auth.signOut({ scope: "local" });

  const { error } = await ctx.supabase.auth.updateUser({ password: parsed.data.next });
  if (error) return { ok: false, error: error.message };
  return { ok: true, message: "Password changed" };
}

/** Signed-out "Forgot password". Never says whether the number has an account. */
export async function requestPasswordReset(input: { phone: string }): Promise<ActionResult> {
  const parsed = z.object({ phone: phoneField }).safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_password_reset", { p_phone: parsed.data.phone });
  if (error) return { ok: false, error: friendlyError(error) };
  return { ok: true };
}

const reset = z.object({ user_id: z.uuid(), password: newPassword });

/**
 * A business owner/admin (for their team) or the platform admin (for anyone) sets a temporary
 * password. The database decides who may (can_reset_password); only then does the service role
 * change the password. Any open reset request for that person is closed.
 */
export async function resetUserPassword(input: z.input<typeof reset>): Promise<ActionResult> {
  const ctx = await getContext();
  if (!ctx) return { ok: false, error: "Not signed in" };
  if (ctx.tenant?.is_demo) return { ok: false, error: DEMO_LOCKED };
  const parsed = reset.safeParse(input);
  if (!parsed.success) return zodErrors(parsed.error.issues);
  const { data: allowed, error: checkError } = await ctx.supabase.rpc("can_reset_password", { p_user: parsed.data.user_id });
  if (checkError) return { ok: false, error: friendlyError(checkError) };
  if (!allowed) return { ok: false, error: "You can't reset this person's password." };

  const { error } = await createAdminClient().auth.admin.updateUserById(parsed.data.user_id, { password: parsed.data.password });
  if (error) return { ok: false, error: error.message };
  await ctx.supabase.from("password_reset_requests")
    .update({ status: "done", resolved_at: new Date().toISOString(), resolved_by: ctx.user.id })
    .eq("user_id", parsed.data.user_id).eq("status", "open");
  revalidatePath("/settings/users");
  revalidatePath("/admin");
  return { ok: true, message: "Temporary password set. Give it to them and ask them to change it after signing in." };
}

/** Closes a reset request without changing the password (e.g. the person remembered it). */
export async function dismissResetRequest(id: string): Promise<ActionResult> {
  const ctx = await getContext();
  if (!ctx) return { ok: false, error: "Not signed in" };
  if (ctx.tenant?.is_demo) return { ok: false, error: DEMO_LOCKED };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid request" };
  const { data, error } = await ctx.supabase.from("password_reset_requests")
    .update({ status: "dismissed", resolved_at: new Date().toISOString(), resolved_by: ctx.user.id })
    .eq("id", id).eq("status", "open").select("id");
  if (error) return { ok: false, error: friendlyError(error) };
  if (!data?.length) return { ok: false, error: "Request not found" };
  revalidatePath("/settings/users");
  revalidatePath("/admin");
  return { ok: true, message: "Request dismissed" };
}
