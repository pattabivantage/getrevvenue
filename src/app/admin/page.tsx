import { redirect } from "next/navigation";
import { Building2, ShieldCheck, Users, CalendarCheck, DoorOpen, Inbox } from "lucide-react";
import { getContext } from "@/lib/context";
import { KpiCard, PageHeader, StatusBadge } from "@/components/app/ui-bits";
import { DataTable, TableCard } from "@/components/app/data-table";
import { dateOnly, money } from "@/lib/format";
import { TenantStatusButton } from "./tenant-status";
import { EditBusiness } from "./edit-business";
import { NewBusiness } from "./new-business";
import { DemoStatusSelect } from "./demo-status";
import { formatPhone } from "@/lib/phone";
import { adminSignOut } from "@/lib/actions/auth";
import { BRAND } from "@/lib/brand";
import { ResetRequests } from "@/components/app/reset-requests";
import { AdminChangePassword } from "./change-password";

export const metadata = { title: "SaaS Admin" };
type D = { id: string; full_name: string; business_name: string; phone: string; email: string | null; city: string | null; venues: string | null; message: string | null; source: string | null; status: "new" | "contacted" | "closed"; created_at: string };
type T = { id: string; name: string; plan: string; status: string; currency: string; created_at: string; members: number; branches: number; halls: number; bookings: number; collected: number };

export default async function AdminPage() {
  const ctx = await getContext();
  if (!ctx?.user.is_super_admin) redirect("/admin/login");
  const [{ data, error }, { data: demos, error: demoError }, { data: resets }] = await Promise.all([
    ctx.supabase.rpc("platform_overview"),
    ctx.supabase.from("demo_requests").select("id, full_name, business_name, phone, email, city, venues, message, source, status, created_at")
      .order("created_at", { ascending: false }).limit(200),
    ctx.supabase.from("password_reset_requests").select("id, user_id, phone, created_at, user:users!password_reset_requests_user_id_fkey(full_name)")
      .eq("status", "open").order("created_at"),
  ]);
  const requests = ((resets ?? []) as unknown as { id: string; user_id: string; phone: string; created_at: string; user: { full_name: string | null } | null }[])
    .map((r) => ({ id: r.id, user_id: r.user_id, phone: formatPhone(r.phone), created_at: r.created_at, name: r.user?.full_name ?? formatPhone(r.phone) }));
  if (error) throw new Error(error.message);
  if (demoError) throw new Error(demoError.message);
  const demoRows = (demos ?? []) as D[];
  const newDemos = demoRows.filter((d) => d.status === "new").length;
  const o = data as { tenants: number; active_tenants: number; users: number; halls: number; bookings: number; tenant_list: T[] };
  return (
    <div className="min-h-screen">
      <header className="flex h-14 items-center gap-3 border-b bg-sidebar px-6 text-white">
        <ShieldCheck className="size-5 text-amber-300" /><span className="font-semibold">{BRAND.name} Platform Admin</span>
        <div className="flex-1" />
        <AdminChangePassword />
        <form action={adminSignOut}><button className="text-sm text-white/70 hover:text-white">Sign out</button></form>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-8">
        <PageHeader title="Platform overview" description={`All businesses on ${BRAND.name}. Business data stays isolated; this view shows only aggregates.`} actions={<NewBusiness />} />
        <ResetRequests requests={requests} />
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
            { header: "", cell: (t) => <div className="flex justify-end gap-1"><EditBusiness tenantId={t.id} name={t.name} /><TenantStatusButton id={t.id} status={t.status} /></div> },
          ]} />
        </TableCard>

        <div id="demo-requests" className="mt-10 flex items-center gap-2">
          <Inbox className="size-5 text-primary" />
          <h2 className="text-lg font-semibold">Demo requests</h2>
          {newDemos > 0 && <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">{newDemos} new</span>}
          <span className="text-sm text-muted-foreground">from the website&apos;s Book a demo form</span>
        </div>
        <TableCard className="mt-3">
          <DataTable<D> rows={demoRows} empty={<p className="py-10 text-center text-sm text-muted-foreground">No demo requests yet.</p>} columns={[
            { header: "Received", cell: (d) => <span className="whitespace-nowrap">{dateOnly(d.created_at, { locale: "en-IN" })}</span> },
            { header: "Name", cell: (d) => <div><div className="font-medium">{d.full_name}</div><div className="text-xs text-muted-foreground">{d.business_name}</div></div> },
            { header: "Contact", cell: (d) => <div className="whitespace-nowrap"><a href={`tel:${d.phone}`} className="text-primary hover:underline">{formatPhone(d.phone)}</a>{d.email && <div className="text-xs"><a href={`mailto:${d.email}`} className="text-muted-foreground hover:underline">{d.email}</a></div>}</div> },
            { header: "City", cell: (d) => d.city ?? "—" },
            { header: "Venues", cell: (d) => d.venues ?? "—" },
            { header: "Message", cell: (d) => <div className="max-w-xs whitespace-pre-line text-xs text-muted-foreground">{d.message ?? "—"}{d.source && d.source !== "demo" && <div className="mt-1 text-[11px] text-primary">{d.source}</div>}</div> },
            { header: "Status", cell: (d) => <DemoStatusSelect id={d.id} status={d.status} /> },
          ]} />
        </TableCard>
      </main>
    </div>
  );
}
