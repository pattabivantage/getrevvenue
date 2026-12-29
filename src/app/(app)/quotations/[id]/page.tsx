import Link from "next/link";
import { notFound } from "next/navigation";
import { Sparkles } from "lucide-react";
import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader, StatusBadge } from "@/components/app/ui-bits";
import { dateOnly, dateTime, money, SLOT_LABEL } from "@/lib/format";
import { can } from "@/lib/permissions";
import { PrintButton } from "../../invoices/[id]/invoice-actions";
import { QuotationActions } from "./quote-actions";

export default async function QuotationPage({ params }: PageProps<"/quotations/[id]">) {
  const { id } = await params;
  const ctx = await requireTenant();
  const loc = localeOf(ctx.tenant);
  const { data: q } = await ctx.supabase.from("quotations")
    .select("*, customer:customers(id, full_name, mobile, address), branch:branches(name, address), approver:users!quotations_approved_by_fkey(full_name), bookings(id, booking_number)")
    .eq("id", id).eq("tenant_id", ctx.tenant.id).maybeSingle();
  if (!q) notFound();
  const { data: items } = await ctx.supabase.from("quotation_items").select("hall_id, description, quantity, unit_price, amount").eq("quotation_id", id).order("sort_order");
  const breakdown = (q.tax_breakdown ?? []) as { name: string; rate: number; amount: number }[];
  const hallIds = [...new Set((items ?? []).map((i) => i.hall_id).filter(Boolean))] as string[];
  const booking = (q.bookings as { id: string; booking_number: string }[])[0];
  const { data: slotTimes } = q.slot
    ? await ctx.supabase.from("time_slots").select("start_min, end_min").eq("tenant_id", ctx.tenant.id).eq("legacy_key", q.slot).maybeSingle()
    : { data: null };

  return (
    <>
      <div className="print:hidden">
        <PageHeader eyebrow={<Link href="/quotations" className="hover:underline">Quotations</Link>} title={`Quotation ${q.quote_number}`}
          description={<span className="flex items-center gap-2"><StatusBadge status={q.status} /> for {q.customer.full_name}</span>}
          actions={<>
            <PrintButton />
            {can(ctx.role, "sales") && <QuotationActions id={q.id} status={q.status} booked={!!booking}
              booking={{ customer_id: q.customer_id, hall_ids: hallIds, event_date: q.event_date, slot: q.slot, enquiry_id: q.enquiry_id, total: Number(q.total) }}
              loc={loc} slotTimes={slotTimes ?? { start_min: 6 * 60, end_min: 23 * 60 }} />}
          </>} />
        {q.ai_generated && (
          <div className="mb-6 flex items-center gap-2 rounded-lg border border-primary/20 bg-accent px-4 py-2.5 text-sm text-accent-foreground">
            <Sparkles className="size-4" /> AI-assisted quotation, approved by {q.approver?.full_name ?? "a team member"} on {dateTime(q.approved_at, loc)}.
          </div>
        )}
        {booking && <div className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">Converted to booking <Link href={`/bookings/${booking.id}`} className="font-medium underline">{booking.booking_number}</Link>.</div>}
      </div>
      <article className="mx-auto max-w-4xl rounded-xl border bg-card p-8 shadow-sm print:border-0 print:shadow-none">
        <header className="flex flex-wrap justify-between gap-6 border-b pb-6">
          <div><div className="text-lg font-semibold">{ctx.tenant.name}</div><div className="text-sm text-muted-foreground">{q.branch.name}</div><div className="text-sm text-muted-foreground">{q.branch.address}</div></div>
          <div className="text-right"><div className="text-xs uppercase tracking-wider text-muted-foreground">Quotation</div><div className="text-xl font-semibold">{q.quote_number}</div>
            <div className="text-sm text-muted-foreground">Date {dateOnly(q.created_at, loc)} · Valid until {dateOnly(q.valid_until, loc)}</div></div>
        </header>
        <div className="grid gap-6 border-b py-6 sm:grid-cols-2">
          <div><div className="text-xs uppercase tracking-wider text-muted-foreground">Prepared for</div><div className="mt-1 font-medium">{q.customer.full_name}</div><div className="text-sm text-muted-foreground">{q.customer.address}</div><div className="text-sm text-muted-foreground">{q.customer.mobile}</div></div>
          <div className="sm:text-right"><div className="text-xs uppercase tracking-wider text-muted-foreground">Event</div><div className="mt-1 font-medium">{q.event_date ? dateOnly(q.event_date, loc, "long") : "Date to be confirmed"}</div><div className="text-sm text-muted-foreground">{q.slot ? SLOT_LABEL[q.slot] : ""}</div></div>
        </div>
        <table className="mt-4 w-full text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2 font-medium">Description</th><th className="py-2 text-right font-medium">Qty</th><th className="py-2 text-right font-medium">Rate</th><th className="py-2 text-right font-medium">Amount</th></tr></thead>
          <tbody>{(items ?? []).map((i, n) => <tr key={n} className="border-b"><td className="py-2.5">{i.description}</td><td className="py-2.5 text-right tabular">{Number(i.quantity)}</td><td className="py-2.5 text-right tabular">{money(i.unit_price, loc)}</td><td className="py-2.5 text-right tabular">{money(i.amount, loc)}</td></tr>)}</tbody>
        </table>
        <div className="ml-auto mt-4 w-full max-w-xs space-y-1.5 text-sm">
          <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span className="tabular">{money(q.subtotal, loc)}</span></div>
          {Number(q.discount) > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Discount</span><span className="tabular">−{money(q.discount, loc)}</span></div>}
          {breakdown.map((b) => <div key={b.name} className="flex justify-between"><span className="text-muted-foreground">{b.name} @ {b.rate}%</span><span className="tabular">{money(b.amount, loc)}</span></div>)}
          <div className="flex justify-between border-t pt-2 text-base font-semibold"><span>Total</span><span className="tabular">{money(q.total, loc)}</span></div>
        </div>
        {q.notes && <div className="mt-8 whitespace-pre-wrap border-t pt-4 text-sm text-muted-foreground">{q.notes}</div>}
      </article>
    </>
  );
}
