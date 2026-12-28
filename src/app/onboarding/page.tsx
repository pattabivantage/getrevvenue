import { redirect } from "next/navigation";
import { getContext } from "@/lib/context";
import { Logo } from "@/components/app/logo";
import { signOut } from "@/lib/actions/auth";
import { OnboardingWizard } from "./wizard";

export const metadata = { title: "Set up your business" };

/** The owner's first sign-in: the platform admin created the business; the owner adds a branch, venue and hall. */
export default async function OnboardingPage() {
  const ctx = await getContext();
  if (!ctx) redirect("/login?next=/onboarding");
  if (!ctx.tenant) {
    if (ctx.user.is_super_admin) redirect("/admin");
    return <Notice title="No business access" text={ctx.suspendedCount > 0
      ? "Your business account has been suspended by the platform administrator. Contact support to restore access."
      : "Your login isn't linked to a business yet. Ask your business owner to add you, or contact support."} />;
  }
  if (ctx.tenant.onboarding_completed) redirect("/dashboard");
  if (ctx.role !== "business_owner" && ctx.role !== "business_admin") {
    return <Notice title={`${ctx.tenant.name} is being set up`} text="Your business owner hasn't finished adding branches and halls yet. Please check back soon." />;
  }

  const [{ data: branches }, { data: venues }, { count: halls }] = await Promise.all([
    ctx.supabase.from("branches").select("id, name").eq("tenant_id", ctx.tenant.id),
    ctx.supabase.from("venues").select("id, name, branch_id").eq("tenant_id", ctx.tenant.id),
    ctx.supabase.from("halls").select("id", { count: "exact", head: true }).eq("tenant_id", ctx.tenant.id),
  ]);
  const step = !branches?.length ? 2 : !halls ? 3 : 4;
  return <OnboardingWizard step={step} tenantName={ctx.tenant.name}
    currency={ctx.tenant.currency} branches={branches ?? []} venues={venues ?? []} />;
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="grid min-h-screen place-items-center bg-muted/40 px-4">
      <div className="w-full max-w-md rounded-2xl border bg-card p-8 text-center shadow-sm">
        <div className="mb-6 flex justify-center"><Logo /></div>
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{text}</p>
        <form action={signOut} className="mt-6"><button className="text-sm font-medium text-primary hover:underline">Sign out</button></form>
      </div>
    </div>
  );
}
