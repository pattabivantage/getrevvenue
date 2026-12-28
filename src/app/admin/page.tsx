import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2, ShieldCheck, Users, CalendarCheck, DoorOpen } from "lucide-react";
import { getContext } from "@/lib/context";
import { KpiCard, PageHeader, StatusBadge } from "@/components/app/ui-bits";
import { DataTable, TableCard } from "@/components/app/data-table";
import { dateOnly, money } from "@/lib/format";
import { TenantStatusButton } from "./tenant-status";
import { NewBusiness } from "./new-business";
import { signOut } from "@/lib/actions/auth";
import { BRAND } from "@/lib/brand";

export const metadata = { title: "SaaS Admin" };
type T = { id: string; name: string; plan: string; status: string; currency: string; created_at: string; members: number; branches: number; halls: number; bookings: number; collected: number };

export default async function AdminPage() {
  const ctx = await getContext();
  if (!ctx) redirect("/login?next=/admin");
  if (!ctx.user.is_super_admin) redirect("/dashboard?denied=1");
  const { data, error } = await ctx.supabase.rpc("platform_overview");
  if (error) throw new Error(error.message);
  const o = data as { tenants: number; active_tenants: number; users: number; halls: number; bookings: number; tenant_list: T[] };
  return (
    <div className="min-h-screen">
      <header className="flex h-14 items-center gap-3 border-b bg-sidebar px-6 text-white">
        <ShieldCheck className="size-5 text-amber-300" /><span className="font-semibold">{BRAND.name} Platform Admin</span>
        <div className="flex-1" />
        {ctx.tenant && <Link href="/dashboard" className="text-sm text-white/70 hover:text-white">Back to app</Link>}
        <form action={signOut}><button className="text-sm text-white/70 hover:text-white">Sign out</button></form>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-8">
        <PageHeader title="Platform overview" description={`All businesses on ${BRAND.name}. Business data stays isolated; this view shows only aggregates.`} actions={<NewBusiness />} />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Businesses" value={o.tenants} icon={Building2} hint={`${o.active_tenants} active`} />
          <KpiCard label="Users" value={o.users} icon={Users} />
          <KpiCard label="Halls managed" value={o.halls} icon={DoorOpen} />
          <KpiCard label="Bookings" value={o.bookings} icon={CalendarCheck} />
        </div>
        <TableCard className="mt-6">
          <DataTable<T> rows={o.tenant_list} columns={[
            { header: "Business", cell: (t) => <span className="font-medium">{t.name}</span> },
            { header: "Plan", cell: (t) => t.plan },
            { header: "Currency", cell: (t) => t.currency },
            { header: "Members", align: "right", cell: (t) => t.members },
            { header: "Branches", align: "right", cell: (t) => t.branches },
            { header: "Halls", align: "right", cell: (t) => t.halls },
            { header: "Bookings", align: "right", cell: (t) => t.bookings },
            { header: "Collected", align: "right", cell: (t) => money(t.collected, { locale: "en-IN", currency: t.currency }) },
            { header: "Joined", cell: (t) => dateOnly(t.created_at, { locale: "en-IN" }) },
            { header: "Status", cell: (t) => <StatusBadge status={t.status} /> },
            { header: "", cell: (t) => <TenantStatusButton id={t.id} status={t.status} /> },
          ]} />
        </TableCard>
      </main>
    </div>
  );
}
