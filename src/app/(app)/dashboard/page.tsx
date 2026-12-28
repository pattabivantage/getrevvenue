import Link from "next/link";
import { CalendarCheck, CalendarSearch, Inbox, IndianRupee, Percent, Receipt, Wallet, Building } from "lucide-react";
import { requireTenant, localeOf } from "@/lib/context";
import { dateOnly, dateTime, money, SLOT_LABEL, titleCase } from "@/lib/format";
import { KpiCard, PageHeader, Section, EmptyState } from "@/components/app/ui-bits";
import { LinkButton } from "@/components/app/link-button";
import { RevenueChart, HBarChart } from "@/components/app/charts";
import { AIInsights } from "./ai-insights";
import { DeniedToast } from "./denied-toast";
import { can } from "@/lib/permissions";

export const metadata = { title: "Dashboard" };

type Metrics = {
  today: string; revenue_month: number; revenue_prev_month: number; invoiced_month: number; outstanding: number;
  upcoming_bookings: number; bookings_month: number; open_enquiries: number; new_enquiries_month: number;
  conversion_rate: number; utilization_30d: number; active_halls: number;
  revenue_by_month: { month: string; collected: number; invoiced: number }[];
  leads_by_status: { status: string; count: number }[];
  bookings_by_hall: { hall: string; bookings: number }[];
  upcoming_events: { id: string; booking_number: string; event_date: string; slot: string; event_type: string | null; customer: string; halls: string }[];
  recent_payments: { id: string; amount: number; method: string; paid_at: string; customer: string; invoice_number: string; invoice_id: string }[];
};

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const ctx = await requireTenant();
  const sp = await searchParams;
  const loc = localeOf(ctx.tenant);
  const { data, error } = await ctx.supabase.rpc("dashboard_metrics", { p_tenant: ctx.tenant.id, p_branch: ctx.branchId });
  if (error) throw new Error(error.message);
  const m = data as Metrics;
  const trend = m.revenue_prev_month > 0 ? ((m.revenue_month - m.revenue_prev_month) / m.revenue_prev_month) * 100 : null;
  const branchName = ctx.branches.find((b) => b.id === ctx.branchId)?.name;
  const CurrencyIcon = ctx.tenant.currency === "INR" ? IndianRupee : Wallet;

  return (
    <>
      {sp.denied && <DeniedToast />}
      <PageHeader
        eyebrow={dateOnly(m.today, loc, "long")}
        title={`Good day, ${(ctx.user.full_name ?? "there").split(" ")[0]}`}
        description={`Here's how ${branchName ?? "all branches"} ${branchName ? "is" : "are"} doing.`}
        actions={can(ctx.role, "sales") ? <LinkButton href="/availability"><CalendarSearch /> Check availability</LinkButton> : undefined}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Collected this month" value={money(m.revenue_month, loc)} icon={CurrencyIcon} trend={trend} hint="vs last month" />
        <KpiCard label="Outstanding receivables" value={money(m.outstanding, loc)} icon={Receipt} hint={<Link href="/invoices?status=outstanding" className="hover:text-primary">View unpaid invoices →</Link>} />
        <KpiCard label="Upcoming bookings" value={m.upcoming_bookings} icon={CalendarCheck} hint={`${m.bookings_month} booked this month`} />
        <KpiCard label="Open enquiries" value={m.open_enquiries} icon={Inbox} hint={`${m.new_enquiries_month} new this month`} />
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <KpiCard label="Enquiry conversion (90 days)" value={`${m.conversion_rate}%`} icon={Percent} />
        <KpiCard label="Hall utilisation (next 30 days)" value={`${m.utilization_30d}%`} icon={Building} hint={`${m.active_halls} active halls`} />
        <KpiCard label="Invoiced this month" value={money(m.invoiced_month, loc)} icon={Receipt} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Section title="Revenue" description="Collected payments vs invoiced, last 6 months" className="xl:col-span-2">
          <RevenueChart data={m.revenue_by_month} loc={loc} />
        </Section>
        <AIInsights />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Section title="Upcoming events" actions={<Link href="/bookings" className="text-xs font-medium text-primary hover:underline">Calendar →</Link>} className="xl:col-span-2">
          {m.upcoming_events.length === 0 ? <EmptyState icon={CalendarCheck} title="No upcoming events" description="Confirmed bookings will appear here." /> : (
            <ul className="-my-2 divide-y">
              {m.upcoming_events.map((e) => (
                <li key={e.id} className="flex items-center gap-4 py-2.5">
                  <div className="w-14 shrink-0 rounded-lg border bg-muted/40 py-1 text-center">
                    <div className="text-[10px] uppercase text-muted-foreground">{new Date(e.event_date + "T00:00:00Z").toLocaleString(loc.locale, { month: "short", timeZone: "UTC" })}</div>
                    <div className="text-lg font-semibold leading-none tabular">{Number(e.event_date.slice(8, 10))}</div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link href={`/bookings/${e.id}`} className="font-medium hover:text-primary">{e.customer}</Link>
                    <div className="truncate text-xs text-muted-foreground">{e.event_type ?? "Event"} · {e.halls} · {SLOT_LABEL[e.slot]}</div>
                  </div>
                  <span className="text-xs text-muted-foreground">{e.booking_number}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Lead pipeline" actions={<Link href="/leads" className="text-xs font-medium text-primary hover:underline">Open →</Link>}>
          <HBarChart data={m.leads_by_status.map((l) => ({ label: titleCase(l.status), value: l.count }))} valueLabel="Leads" />
        </Section>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Section title="Recent payments" className="xl:col-span-2" actions={<Link href="/payments" className="text-xs font-medium text-primary hover:underline">All payments →</Link>}>
          {m.recent_payments.length === 0 ? <EmptyState icon={Wallet} title="No payments yet" /> : (
            <table className="w-full text-sm">
              <tbody>
                {m.recent_payments.map((p) => (
                  <tr key={p.id} className="border-b last:border-0">
                    <td className="py-2.5 font-medium">{p.customer}</td>
                    <td className="py-2.5"><Link href={`/invoices/${p.invoice_id}`} className="text-muted-foreground hover:text-primary">{p.invoice_number}</Link></td>
                    <td className="py-2.5 text-muted-foreground">{titleCase(p.method)}</td>
                    <td className="py-2.5 text-muted-foreground">{dateTime(p.paid_at, loc)}</td>
                    <td className="py-2.5 text-right font-medium tabular">{money(p.amount, loc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
        <Section title="Bookings by hall" description="Last 6 months and upcoming">
          <HBarChart data={m.bookings_by_hall.map((b) => ({ label: b.hall, value: b.bookings }))} valueLabel="Bookings" />
        </Section>
      </div>
    </>
  );
}
