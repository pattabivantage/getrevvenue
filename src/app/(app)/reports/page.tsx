import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader, Section, KpiCard, EmptyState } from "@/components/app/ui-bits";
import { RevenueChart, HBarChart, MoneyHBar, TrendLine } from "@/components/app/charts";
import { RangeFilter } from "./range-filter";
import { money, titleCase, todayIn } from "@/lib/format";

export const metadata = { title: "Reports" };

const monthKey = (d: string) => d.slice(0, 7);
function months(from: string, to: string) {
  const out: string[] = [];
  const d = new Date(from.slice(0, 7) + "-01T00:00:00Z");
  while (d.toISOString().slice(0, 7) <= to.slice(0, 7)) { out.push(d.toISOString().slice(0, 7)); d.setUTCMonth(d.getUTCMonth() + 1); }
  return out;
}

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const ctx = await requireTenant();
  const sp = await searchParams;
  const loc = localeOf(ctx.tenant);
  const today = todayIn(ctx.tenant.timezone);
  const defFrom = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 6, 1)).toISOString().slice(0, 10);
  const from = typeof sp.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : defFrom;
  const to = typeof sp.to === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : today;
  const sb = ctx.supabase;
  const t = ctx.tenant.id;

  let pq = sb.from("payments").select("amount, method, paid_at, invoice:invoices!inner(branch_id, branch:branches(name))").eq("tenant_id", t).gte("paid_at", `${from}T00:00:00`).lte("paid_at", `${to}T23:59:59`).limit(10000);
  let iq = sb.from("invoices").select("total, issue_date").eq("tenant_id", t).neq("status", "void").gte("issue_date", from).lte("issue_date", to).limit(10000);
  let bq = sb.from("booking_halls").select("event_date, booking_id, hall:halls!booking_halls_hall_fkey!inner(name, branch_id), booking:bookings!inner(status, event_type)").eq("tenant_id", t).eq("is_active", true).gte("event_date", from).lte("event_date", to).limit(10000);
  let eq = sb.from("enquiries").select("status, event_type, created_at, branch_id").eq("tenant_id", t).gte("created_at", `${from}T00:00:00`).lte("created_at", `${to}T23:59:59`).limit(10000);
  let lq = sb.from("leads").select("source, status").eq("tenant_id", t).gte("created_at", `${from}T00:00:00`).lte("created_at", `${to}T23:59:59`).limit(10000);
  if (ctx.branchId) {
    pq = pq.eq("invoices.branch_id", ctx.branchId); iq = iq.eq("branch_id", ctx.branchId); bq = bq.eq("halls.branch_id", ctx.branchId);
    eq = eq.eq("branch_id", ctx.branchId); lq = lq.eq("branch_id", ctx.branchId);
  }
  const [p, i, b, e, l] = await Promise.all([pq, iq, bq, eq, lq]);
  for (const r of [p, i, b, e, l]) if (r.error) throw new Error(r.error.message);

  const pays = (p.data ?? []) as unknown as { amount: number; method: string; paid_at: string; invoice: { branch: { name: string } | null } }[];
  const invs = i.data ?? [];
  const bhs = (b.data ?? []) as unknown as { event_date: string; booking_id: string; hall: { name: string }; booking: { event_type: string | null } }[];
  // One row per booking (a combined or multi-hall booking has several hall rows).
  const bookingsOnce = Object.values(Object.fromEntries(bhs.map((x) => [x.booking_id, x])));
  const enqs = e.data ?? [];
  const leads = l.data ?? [];

  const ms = months(from, to);
  const label = (m: string) => new Date(m + "-01T00:00:00Z").toLocaleString(loc.locale, { month: "short", year: "2-digit", timeZone: "UTC" });
  const revenue = ms.map((m) => ({
    month: label(m),
    collected: pays.filter((x) => monthKey(x.paid_at) === m).reduce((s, x) => s + Number(x.amount), 0),
    invoiced: invs.filter((x) => monthKey(x.issue_date) === m).reduce((s, x) => s + Number(x.total), 0),
  }));
  const group = <T,>(rows: T[], key: (r: T) => string, val: (r: T) => number = () => 1) =>
    Object.entries(rows.reduce<Record<string, number>>((a, r) => ({ ...a, [key(r)]: (a[key(r)] ?? 0) + val(r) }), {}))
      .map(([label, value]) => ({ label, value })).sort((a, z) => z.value - a.value);

  const collected = pays.reduce((s, x) => s + Number(x.amount), 0);
  const converted = enqs.filter((x) => x.status === "converted").length;
  const won = leads.filter((x) => x.status === "won").length;

  return (
    <>
      <PageHeader title="Reports & analytics" description="Revenue, utilisation and sales performance for the selected period." actions={<RangeFilter from={from} to={to} />} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Collected" value={money(collected, loc)} hint={`${pays.length} payments`} />
        <KpiCard label="Invoiced" value={money(invs.reduce((s, x) => s + Number(x.total), 0), loc)} hint={`${invs.length} invoices`} />
        <KpiCard label="Hall-days booked" value={bhs.length} />
        <KpiCard label="Enquiry conversion" value={enqs.length ? `${Math.round((converted / enqs.length) * 100)}%` : "—"} hint={`${converted} of ${enqs.length} enquiries · ${won} leads won`} />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Section title="Revenue by month" description="Collected vs invoiced"><RevenueChart data={revenue} loc={loc} /></Section>
        <Section title="Enquiries per month"><TrendLine valueLabel="Enquiries" data={ms.map((m) => ({ label: label(m), value: enqs.filter((x) => monthKey(x.created_at) === m).length }))} /></Section>
        <Section title="Collections by branch">{pays.length ? <MoneyHBar loc={loc} valueLabel="Collected" data={group(pays, (x) => x.invoice.branch?.name ?? "—", (x) => Number(x.amount))} /> : <EmptyState title="No payments in this period" />}</Section>
        <Section title="Collections by payment method">{pays.length ? <MoneyHBar loc={loc} valueLabel="Collected" data={group(pays, (x) => titleCase(x.method), (x) => Number(x.amount))} /> : <EmptyState title="No payments in this period" />}</Section>
        <Section title="Bookings by hall">{bhs.length ? <HBarChart valueLabel="Hall-days" data={group(bhs, (x) => x.hall.name)} /> : <EmptyState title="No bookings in this period" />}</Section>
        <Section title="Bookings by event type">{bhs.length ? <HBarChart valueLabel="Bookings" data={group(bookingsOnce, (x) => x.booking.event_type ?? "Other")} /> : <EmptyState title="No bookings in this period" />}</Section>
        <Section title="Lead sources">{leads.length ? <HBarChart valueLabel="Leads" data={group(leads, (x) => titleCase(x.source))} /> : <EmptyState title="No leads in this period" />}</Section>
        <Section title="Enquiry outcomes">{enqs.length ? <HBarChart valueLabel="Enquiries" data={group(enqs, (x) => titleCase(x.status))} /> : <EmptyState title="No enquiries in this period" />}</Section>
      </div>
    </>
  );
}
