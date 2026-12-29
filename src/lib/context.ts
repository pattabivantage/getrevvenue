import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Role, Capability } from "@/lib/permissions";
import { can } from "@/lib/permissions";

export const TENANT_COOKIE = "hall_tenant";
export const BRANCH_COOKIE = "hall_branch";

export type Tenant = {
  id: string; name: string; currency: string; timezone: string; locale: string; date_format: string;
  tax_label: string; tax_registration_no: string | null; tax_components: { name: string; rate: number }[];
  tax_enabled: boolean; prices_include_tax: boolean; invoice_prefix: string; quotation_prefix: string; booking_prefix: string;
  hold_minutes: number; onboarding_completed: boolean; plan: string;
  booking_buffer_minutes: number; half_day_hours: number;
  /** A shared demo business: AI is off, and passwords and the team can't be changed. */
  is_demo: boolean;
};

export const DEMO_LOCKED = "This is a shared demo account, so this can't be changed here.";
export const DEMO_NO_AI = "AI features are turned off in the demo account.";
export type Branch = { id: string; name: string; city: string | null };
export type Membership = { tenant_id: string; role_key: Role; tenant: { id: string; name: string } };

/**
 * Resolves the signed-in user, their memberships and the active tenant.
 * The tenant cookie is only a preference: it is accepted only if the user has an
 * active membership for it (and RLS enforces the same rule on every query).
 */
export const getContext = cache(async () => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;

  const [{ data: profile }, { data: memberships }] = await Promise.all([
    supabase.from("users").select("id, email, full_name, phone, is_super_admin").eq("id", auth.user.id).single(),
    supabase.from("tenant_memberships").select("tenant_id, role_key, tenant:tenants(id, name)")
      .eq("user_id", auth.user.id).eq("status", "active"),
  ]);
  const ms = ((memberships ?? []) as unknown as Membership[]).filter((m) => m.tenant);
  const jar = await cookies();
  const wanted = jar.get(TENANT_COOKIE)?.value;
  const active = ms.find((m) => m.tenant_id === wanted) ?? ms[0] ?? null;

  let tenant: Tenant | null = null;
  let branches: Branch[] = [];
  if (active) {
    const [t, b] = await Promise.all([
      supabase.from("tenants").select("*").eq("id", active.tenant_id).single(),
      supabase.from("branches").select("id, name, city").eq("tenant_id", active.tenant_id).eq("is_active", true).order("name"),
    ]);
    tenant = t.data as Tenant;
    branches = (b.data ?? []) as Branch[];
  }
  const branchPref = jar.get(BRANCH_COOKIE)?.value;
  const branchId = branches.some((b) => b.id === branchPref) ? branchPref! : null;

  return {
    supabase,
    user: profile ?? { id: auth.user.id, email: auth.user.email!, full_name: null, phone: null, is_super_admin: false },
    memberships: ms,
    /** Memberships whose business is hidden because the platform suspended it. */
    suspendedCount: (memberships?.length ?? 0) - ms.length,
    tenant,
    role: (active?.role_key ?? null) as Role | null,
    branches,
    branchId,
  };
});

export type AppContext = NonNullable<Awaited<ReturnType<typeof getContext>>>;
export type TenantContext = AppContext & { tenant: Tenant; role: Role };

/** For pages inside the app shell. Sends users without a business to onboarding. */
export async function requireTenant(): Promise<TenantContext> {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  if (!ctx.tenant || !ctx.role) redirect(ctx.user.is_super_admin ? "/admin" : "/onboarding");
  return ctx as TenantContext;
}

export async function requireCapability(cap: Capability): Promise<TenantContext> {
  const ctx = await requireTenant();
  if (!can(ctx.role, cap)) redirect("/dashboard?denied=1");
  return ctx;
}

export const localeOf = (t: Tenant) => ({ locale: t.locale, currency: t.currency, timezone: t.timezone });
