import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { requireTenant } from "@/lib/context";
import { userContact } from "@/lib/phone";

// Every page here depends on the signed-in session, so the shell streams in behind a skeleton.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <AuthedShell>{children}</AuthedShell>
    </Suspense>
  );
}

async function AuthedShell({ children }: { children: React.ReactNode }) {
  const ctx = await requireTenant();
  if (!ctx.tenant.onboarding_completed) redirect("/onboarding");
  return (
    <AppShell
      user={{ full_name: ctx.user.full_name, contact: userContact(ctx.user), is_super_admin: ctx.user.is_super_admin }}
      role={ctx.role}
      tenant={{ id: ctx.tenant.id, name: ctx.tenant.name, currency: ctx.tenant.currency, is_demo: !!ctx.tenant.is_demo }}
      tenants={ctx.memberships.map((m) => m.tenant)}
      branches={ctx.branches}
      branchId={ctx.branchId}
    >
      {children}
    </AppShell>
  );
}

function ShellSkeleton() {
  return (
    <div className="flex min-h-screen">
      <div className="hidden w-60 shrink-0 bg-sidebar lg:block" />
      <div className="flex-1">
        <div className="h-14 border-b" />
        <div className="space-y-6 px-8 py-6">
          <Skeleton className="h-8 w-64" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>
          <Skeleton className="h-80" />
        </div>
      </div>
    </div>
  );
}
