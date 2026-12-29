import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader, Section, StatusBadge, EmptyState } from "@/components/app/ui-bits";
import { dateOnly, dateTime, money, nowLocalInput, titleCase } from "@/lib/format";
import { can } from "@/lib/permissions";
import { RecordPayment, PrintButton } from "./invoice-actions";

export default async function InvoicePage({ params }: PageProps<"/invoices/[id]">) {
  const { id } = await params;
  const ctx = await requireTenant();
  const loc = localeOf(ctx.tenant);
  const sb = ctx.supabase;
  const { data: inv } = await sb.from("invoices")
    .select("*, customer:customers(id, full_name, mobile, email, address), branch:branches(name, address, phone), booking:bookings(id, booking_number, event_date, slot, event_type)")
    .eq("id", id).eq("tenant_id", ctx.tenant.id).maybeSingle();
  if (!inv) notFound();
  const [{ data: items }, { data: payments }, { data: org }] = await Promise.all([
    sb.from("invoice_items").select("description, quantity, unit_price, amount").eq("invoice_id", id).order("sort_order"),
    sb.from("payments").select("id, amount, method, reference, paid_at, recorder:users!payments_recorded_by_fkey(full_name)").eq("invoice_id", id).order("paid_at"),
    sb.from("organizations").select("legal_name, tax_id").eq("tenant_id", ctx.tenant.id).limit(1).maybeSingle(),
  ]);
  const balance = Number(inv.total) - Number(inv.amount_paid);
  const breakdown = (inv.tax_breakdown ?? []) as { name: string; rate: number; amount: number }[];
  const taxed = breakdown.length > 0;

  return (
    <>
      <div className="print:hidden">
        <PageHeader eyebrow={<Link href="/invoices" className="hover:underline">Invoices</Link>} title={`Invoice ${inv.invoice_number}`}
          description={<span className="flex items-center gap-2"><StatusBadge status={inv.status} /> Balance due {money(balance, loc)}</span>}
          actions={<>
            <PrintButton />
            {can(ctx.role, "billing") && balance > 0 && !["void", "draft"].includes(inv.status) && (
              <RecordPayment invoiceId={inv.id} balance={balance} loc={loc} now={nowLocalInput(ctx.tenant.timezone)} />
            )}
          </>} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <article className="rounded-xl border bg-card p-8 shadow-sm lg:col-span-2 print:col-span-3 print:border-0 print:shadow-none">
          <header className="flex flex-wrap items-start justify-between gap-6 border-b pb-6">
            <div>
              <div className="text-lg font-semibold">{org?.legal_name ?? ctx.tenant.name}</div>
              <div className="mt-1 text-sm text-muted-foreground">{inv.branch.name}</div>
              {inv.branch.address && <div className="text-sm text-muted-foreground">{inv.branch.address}</div>}
              {taxed && (ctx.tenant.tax_registration_no || org?.tax_id) && <div className="mt-1 text-sm">{ctx.tenant.tax_label} No: {ctx.tenant.tax_registration_no ?? org?.tax_id}</div>}
            </div>
            <div className="text-right">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">{taxed ? "Tax invoice" : "Invoice"}</div>
              <div className="text-xl font-semibold">{inv.invoice_number}</div>
              <div className="mt-1 text-sm text-muted-foreground">Issued {dateOnly(inv.issue_date, loc)}</div>
              <div className="text-sm text-muted-foreground">Due {dateOnly(inv.due_date, loc)}</div>
            </div>
          </header>
          <div className="grid gap-6 border-b py-6 sm:grid-cols-2">
            <div>
              <div className="text-xs uppercase tracking-wider text-muted-foreground">Bill to</div>
              <div className="mt-1 font-medium">{inv.customer.full_name}</div>
              <div className="text-sm text-muted-foreground">{inv.customer.address}</div>
              <div className="text-sm text-muted-foreground">{inv.customer.mobile}</div>
            </div>
            {inv.booking && (
              <div className="sm:text-right">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">Event</div>
                <div className="mt-1 font-medium">{inv.booking.event_type ?? "Event"} · {dateOnly(inv.booking.event_date, loc, "long")}</div>
                <Link href={`/bookings/${inv.booking.id}`} className="text-sm text-primary print:text-foreground">Booking {inv.booking.booking_number}</Link>
              </div>
            )}
          </div>
          <table className="mt-4 w-full text-sm">
            <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2 font-medium">Description</th><th className="py-2 text-right font-medium">Qty</th><th className="py-2 text-right font-medium">Rate</th><th className="py-2 text-right font-medium">Amount</th></tr></thead>
            <tbody>{(items ?? []).map((i, n) => (
              <tr key={n} className="border-b"><td className="py-2.5">{i.description}</td><td className="py-2.5 text-right tabular">{Number(i.quantity)}</td><td className="py-2.5 text-right tabular">{money(i.unit_price, loc)}</td><td className="py-2.5 text-right tabular">{money(i.amount, loc)}</td></tr>
            ))}</tbody>
          </table>
          <div className="ml-auto mt-4 w-full max-w-xs space-y-1.5 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span className="tabular">{money(inv.subtotal, loc)}</span></div>
            {Number(inv.discount) > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Discount</span><span className="tabular">−{money(inv.discount, loc)}</span></div>}
            {breakdown.map((b) => <div key={b.name} className="flex justify-between"><span className="text-muted-foreground">{b.name} @ {b.rate}%</span><span className="tabular">{money(b.amount, loc)}</span></div>)}
            {taxed && ctx.tenant.prices_include_tax && <div className="text-xs text-muted-foreground">Prices include {ctx.tenant.tax_label}</div>}
            <div className="flex justify-between border-t pt-2 text-base font-semibold"><span>Total</span><span className="tabular">{money(inv.total, loc)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Paid</span><span className="tabular">{money(inv.amount_paid, loc)}</span></div>
            <div className="flex justify-between font-semibold"><span>Balance due</span><span className="tabular">{money(balance, loc)}</span></div>
          </div>
        </article>

        <Section title="Payments" className="print:hidden">
          {!payments?.length ? <EmptyState title="No payments recorded" /> : (
            <ul className="-my-2 divide-y">{payments.map((p) => (
              <li key={p.id} className="py-2.5 text-sm">
                <div className="flex justify-between font-medium"><span>{titleCase(p.method)}</span><span className="tabular">{money(p.amount, loc)}</span></div>
                <div className="text-xs text-muted-foreground">{dateTime(p.paid_at, loc)}{p.reference ? ` · Ref ${p.reference}` : ""}</div>
                {(p.recorder as unknown as { full_name: string } | null)?.full_name && <div className="text-xs text-muted-foreground">Recorded by {(p.recorder as unknown as { full_name: string }).full_name}</div>}
              </li>))}</ul>
          )}
        </Section>
      </div>
    </>
  );
}
