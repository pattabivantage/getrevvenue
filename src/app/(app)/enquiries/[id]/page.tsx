import Link from "next/link";
import { taxConfig } from "@/lib/tax";
import { notFound } from "next/navigation";
import { Sparkles } from "lucide-react";
import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader, Section, StatusBadge, DescList, EmptyState } from "@/components/app/ui-bits";
import { dateOnly, dateTime, money, SLOT_LABEL } from "@/lib/format";
import { can } from "@/lib/permissions";
import { EnquiryActions } from "./actions";

export default async function EnquiryPage({ params }: PageProps<"/enquiries/[id]">) {
  const { id } = await params;
  const ctx = await requireTenant();
  const loc = localeOf(ctx.tenant);
  const sb = ctx.supabase;
  const { data: e } = await sb.from("enquiries")
    .select("*, customer:customers(id, full_name, mobile, email, address, city), hall:halls(id, name, price_full_day, price_half_day, capacity_seated), branch:branches(id, name), lead:leads(id, title, status), assignee:users!enquiries_assigned_to_fkey(full_name)")
    .eq("id", id).eq("tenant_id", ctx.tenant.id).maybeSingle();
  if (!e) notFound();

  const [{ data: quotes }, { data: bookings }, { data: holds }, { data: avail }, { data: slotTimes }] = await Promise.all([
    sb.from("quotations").select("id, quote_number, status, total, created_at, ai_generated").eq("enquiry_id", id).order("created_at", { ascending: false }),
    sb.from("bookings").select("id, booking_number, status, invoices(id, invoice_number, status)").eq("enquiry_id", id),
    sb.from("booking_holds").select("id, expires_at").eq("enquiry_id", id).eq("status", "active").gt("expires_at", new Date().toISOString()),
    sb.rpc("check_hall_availability", { p_tenant: ctx.tenant.id, p_date: e.event_date, p_slot: e.slot, p_branch: e.branch_id, p_ignore_enquiry: id }),
    sb.from("time_slots").select("start_min, end_min").eq("tenant_id", ctx.tenant.id).eq("legacy_key", e.slot).maybeSingle(),
  ]);
  const hallAvail = ((avail ?? []) as { hall_id: string; available: boolean; conflict: string | null }[]).find((a) => a.hall_id === e.hall_id);
  const price = Number(e.slot === "full_day" ? e.hall.price_full_day : e.hall.price_half_day);
  const ai = e.ai_extracted as { summary?: string; services?: string[]; urgency?: string } | null;

  return (
    <>
      <PageHeader eyebrow={<Link href="/enquiries" className="hover:underline">Enquiries</Link>}
        title={`${e.event_type} · ${e.customer.full_name}`}
        description={<span className="flex flex-wrap items-center gap-2"><StatusBadge status={e.status} /> {e.hall.name}, {e.branch.name} · {dateOnly(e.event_date, loc, "long")} · {SLOT_LABEL[e.slot]}</span>}
        actions={can(ctx.role, "sales") ? (
          <EnquiryActions loc={loc} enquiry={{ id: e.id, status: e.status, customer_id: e.customer_id, hall_id: e.hall_id, branch_id: e.branch_id, event_date: e.event_date, slot: e.slot, event_type: e.event_type, guest_count: e.guest_count }}
            slotTimes={slotTimes ?? { start_min: 6 * 60, end_min: 23 * 60 }}
            hallName={e.hall.name} price={price} available={hallAvail?.available ?? false} conflict={hallAvail?.conflict ?? null}
            hold={holds?.[0] ?? null} quotes={(quotes ?? []).filter((q) => !["rejected", "expired"].includes(q.status)).map((q) => ({ id: q.id, quote_number: q.quote_number, total: Number(q.total) }))}
            tax={taxConfig(ctx.tenant)} />
        ) : undefined}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section title="Event details">
            <DescList items={[
              ["Hall", e.hall.name], ["Branch", e.branch.name], ["Date", dateOnly(e.event_date, loc, "long")], ["Slot", SLOT_LABEL[e.slot]],
              ["Guests", e.guest_count ?? "—"], ["Hall capacity", `${e.hall.capacity_seated} seated`],
              ["Budget", e.budget ? money(e.budget, loc) : "—"], ["Hall price", ctx.tenant.tax_enabled && !ctx.tenant.prices_include_tax ? `${money(price, loc)} + ${ctx.tenant.tax_label}` : money(price, loc)],
              ["Assigned to", e.assignee?.full_name ?? "—"], ["Created", dateTime(e.created_at, loc)],
            ]} />
            {e.message && <div className="mt-5 whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-sm">{e.message}</div>}
            {ai?.summary && <div className="mt-3 flex gap-2 rounded-lg border border-primary/15 bg-accent/60 p-3 text-sm"><Sparkles className="mt-0.5 size-4 shrink-0 text-primary" /><div><span className="font-medium">AI:</span> {ai.summary}{ai.services?.length ? ` Services: ${ai.services.join(", ")}.` : ""}</div></div>}
          </Section>
          <Section title="Quotations">
            {!quotes?.length ? <EmptyState title="No quotations yet" description="Create a quotation to share pricing with the customer." /> : (
              <ul className="-my-2 divide-y">{quotes.map((q) => (
                <li key={q.id} className="flex items-center justify-between py-2.5 text-sm">
                  <Link href={`/quotations/${q.id}`} className="font-medium hover:text-primary">{q.quote_number}{q.ai_generated && <span className="ml-2 text-xs text-primary">AI-assisted</span>}</Link>
                  <span className="flex items-center gap-3"><span className="tabular">{money(q.total, loc)}</span><StatusBadge status={q.status} /></span>
                </li>))}</ul>
            )}
          </Section>
        </div>
        <div className="space-y-6">
          <Section title="Customer" actions={<Link href={`/customers/${e.customer.id}`} className="text-xs font-medium text-primary hover:underline">Profile →</Link>}>
            <div className="font-medium">{e.customer.full_name}</div>
            <div className="mt-1 text-sm text-muted-foreground">{e.customer.mobile}</div>
            {e.customer.email && <div className="text-sm text-muted-foreground">{e.customer.email}</div>}
            <div className="mt-2 text-sm">{e.customer.address}</div>
          </Section>
          <Section title="Status">
            <div className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Hall on this date</span>
                {e.status === "converted" ? <StatusBadge status="confirmed" /> : hallAvail?.available ? <span className="font-medium text-emerald-700">Available</span> : <span className="font-medium text-rose-700">{hallAvail?.conflict ?? "Unavailable"}</span>}</div>
              {holds?.[0] && <div className="flex justify-between"><span className="text-muted-foreground">Held until</span><span className="font-medium">{dateTime(holds[0].expires_at, loc)}</span></div>}
              {e.lead && <div className="flex justify-between"><span className="text-muted-foreground">Lead</span><Link href={`/leads/${e.lead.id}`} className="font-medium hover:text-primary"><StatusBadge status={e.lead.status} /></Link></div>}
              {bookings?.map((b) => (
                <div key={b.id} className="space-y-2 rounded-lg border bg-emerald-50/50 p-3">
                  <div className="flex justify-between"><span>Booking</span><Link href={`/bookings/${b.id}`} className="font-medium text-primary">{b.booking_number}</Link></div>
                  {(b.invoices as { id: string; invoice_number: string; status: string }[]).map((i) => (
                    <div key={i.id} className="flex justify-between"><span>Invoice</span><Link href={`/invoices/${i.id}`} className="font-medium text-primary">{i.invoice_number}</Link></div>
                  ))}
                </div>
              ))}
            </div>
          </Section>
        </div>
      </div>
    </>
  );
}
