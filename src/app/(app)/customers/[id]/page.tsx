import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarSearch } from "lucide-react";
import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader, Section, StatusBadge, DescList, KpiCard, EmptyState } from "@/components/app/ui-bits";
import { CustomerFormDialog } from "@/components/app/customer-form";
import { LinkButton } from "@/components/app/link-button";
import { dateOnly, money, whenLabel } from "@/lib/format";
import { can } from "@/lib/permissions";

export default async function CustomerPage({ params }: PageProps<"/customers/[id]">) {
  const { id } = await params;
  const ctx = await requireTenant();
  const loc = localeOf(ctx.tenant);
  const sb = ctx.supabase;
  const { data: c } = await sb.from("customers").select("*").eq("id", id).eq("tenant_id", ctx.tenant.id).maybeSingle();
  if (!c) notFound();
  const [{ data: enq }, { data: bk }, { data: inv }, { data: leads }] = await Promise.all([
    sb.from("enquiries").select("id, event_date, slot, event_type, status, hall:halls(name)").eq("customer_id", id).order("event_date", { ascending: false }),
    sb.from("bookings").select("id, booking_number, event_date, slot, slot_label, start_min, end_min, status, total_amount").eq("customer_id", id).order("event_date", { ascending: false }),
    sb.from("invoices").select("id, invoice_number, status, total, amount_paid").eq("customer_id", id).neq("status", "void"),
    sb.from("leads").select("id, title, status").eq("customer_id", id),
  ]);
  const lifetime = (inv ?? []).reduce((s, i) => s + Number(i.amount_paid), 0);
  const due = (inv ?? []).reduce((s, i) => s + Number(i.total) - Number(i.amount_paid), 0);

  return (
    <>
      <PageHeader eyebrow={<Link href="/customers" className="hover:underline">Customers</Link>} title={c.full_name} description={`${c.mobile}${c.city ? ` · ${c.city}` : ""}`}
        actions={can(ctx.role, "sales") ? <><LinkButton variant="outline" href="/availability"><CalendarSearch /> New enquiry</LinkButton><CustomerFormDialog initial={c} /></> : undefined} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <KpiCard label="Lifetime paid" value={money(lifetime, loc)} />
        <KpiCard label="Balance due" value={money(due, loc)} />
        <KpiCard label="Bookings" value={bk?.length ?? 0} hint={`${enq?.length ?? 0} enquiries`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Section title="Contact">
          <DescList items={[["Mobile", c.mobile], ["Alternate mobile", c.alt_mobile ?? "—"], ["Email", c.email], ["City", c.city], ["Customer since", dateOnly(c.created_at, loc)]]} />
          <div className="mt-4 text-sm"><div className="text-xs text-muted-foreground">Address</div>{c.address}</div>
          {c.notes && <div className="mt-4 rounded-lg bg-muted/50 p-3 text-sm">{c.notes}</div>}
          {!!leads?.length && <div className="mt-4 space-y-1 text-sm">{leads.map((l) => <Link key={l.id} href={`/leads/${l.id}`} className="flex justify-between hover:text-primary"><span>{l.title}</span><StatusBadge status={l.status} /></Link>)}</div>}
        </Section>
        <div className="space-y-6 lg:col-span-2">
          <Section title="Bookings">
            {!bk?.length ? <EmptyState title="No bookings yet" /> : <ul className="-my-2 divide-y">{bk.map((b) => (
              <li key={b.id} className="flex items-center justify-between py-2.5 text-sm">
                <Link href={`/bookings/${b.id}`} className="font-medium hover:text-primary">{b.booking_number} · {dateOnly(b.event_date, loc)} · {whenLabel(b)}</Link>
                <span className="flex items-center gap-3"><span className="tabular">{money(b.total_amount, loc)}</span><StatusBadge status={b.status} /></span>
              </li>))}</ul>}
          </Section>
          <Section title="Enquiries">
            {!enq?.length ? <EmptyState title="No enquiries" /> : <ul className="-my-2 divide-y">{enq.map((e) => (
              <li key={e.id} className="flex items-center justify-between py-2.5 text-sm">
                <Link href={`/enquiries/${e.id}`} className="font-medium hover:text-primary">{e.event_type} · {(e.hall as unknown as { name: string })?.name} · {dateOnly(e.event_date, loc)}</Link>
                <StatusBadge status={e.status} />
              </li>))}</ul>}
          </Section>
          <Section title="Invoices">
            {!inv?.length ? <EmptyState title="No invoices" /> : <ul className="-my-2 divide-y">{inv.map((i) => (
              <li key={i.id} className="flex items-center justify-between py-2.5 text-sm">
                <Link href={`/invoices/${i.id}`} className="font-medium hover:text-primary">{i.invoice_number}</Link>
                <span className="flex items-center gap-3"><span className="tabular">{money(i.total, loc)}</span><StatusBadge status={i.status} /></span>
              </li>))}</ul>}
          </Section>
        </div>
      </div>
    </>
  );
}
