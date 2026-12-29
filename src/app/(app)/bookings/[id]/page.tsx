import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader, Section, StatusBadge, DescList } from "@/components/app/ui-bits";
import { dateOnly, dateTime, money, whenLabel } from "@/lib/format";
import { can } from "@/lib/permissions";
import { CancelBooking } from "./cancel";
import { createAdminClient } from "@/lib/supabase/server";

export default async function BookingPage({ params }: PageProps<"/bookings/[id]">) {
  const { id } = await params;
  const ctx = await requireTenant();
  const loc = localeOf(ctx.tenant);
  const { data: b } = await ctx.supabase.from("bookings")
    .select("*, customer:customers(id, full_name, mobile, alt_mobile, address), branch:branches(name), enquiry:enquiries(id), quotation:quotations(id, quote_number), creator:users!bookings_created_by_fkey(full_name), booking_halls(hall:halls!booking_halls_hall_fkey(id, name, capacity_seated, venue:venues(name)), sold_as:halls!booking_halls_sold_as_fkey(id, name, capacity_seated, venue:venues(name))), invoices(id, invoice_number, status, total, amount_paid)")
    .eq("id", id).eq("tenant_id", ctx.tenant.id).maybeSingle();
  if (!b) notFound();
  // The booking was read under the user's own access rules, so its photo may be shown to them.
  const photoUrl = b.order_photo_path
    ? (await createAdminClient().storage.from("booking-photos").createSignedUrl(b.order_photo_path, 60 * 30)).data?.signedUrl ?? null
    : null;
  type H = { id: string; name: string; capacity_seated: number; venue: { name: string } };
  // A combined hall is reserved as its physical halls; show it once, with the halls it includes.
  const reserved = Object.values((b.booking_halls as { hall: H; sold_as: H | null }[]).reduce<Record<string, { hall: H; parts: string[] }>>((acc, x) => {
    const shown = x.sold_as ?? x.hall;
    acc[shown.id] ??= { hall: shown, parts: [] };
    if (x.sold_as) acc[shown.id].parts.push(x.hall.name);
    return acc;
  }, {}));
  const invoices = b.invoices as { id: string; invoice_number: string; status: string; total: number; amount_paid: number }[];
  return (
    <>
      <PageHeader eyebrow={<Link href="/bookings" className="hover:underline">Bookings</Link>} title={`Booking ${b.booking_number}`}
        description={<span className="flex items-center gap-2"><StatusBadge status={b.status} /> {b.customer.full_name} · {dateOnly(b.event_date, loc, "long")} · {whenLabel(b)}</span>}
        actions={can(ctx.role, "cancel") && b.status === "confirmed" ? <CancelBooking id={b.id} /> : undefined} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section title="Event">
            <DescList items={[
              ["Booked on", dateTime(b.created_at, loc)], ["Booked by", b.creator?.full_name],
              ["Event date", dateOnly(b.event_date, loc, "long")], ["Hall needed", whenLabel(b)], ["Event type", b.event_type], ["Number of pax", b.guest_count],
              ["Food service", b.food_service === "buffet" ? "Buffet" : b.food_service === "dine" ? "Dine (served)" : "—"], ["Referred by", b.referred_by ?? "—"],
              ["AC charges", Number(b.ac_charge) > 0 ? money(b.ac_charge, loc) : "—"], ["EB charges", Number(b.eb_charge) > 0 ? money(b.eb_charge, loc) : "—"],
              ["Branch", b.branch.name], ["Booking value", money(b.total_amount, loc)],
              ["From enquiry", b.enquiry ? <Link key="e" href={`/enquiries/${b.enquiry.id}`} className="text-primary hover:underline">View enquiry</Link> : "—"],
              ["From quotation", b.quotation ? <Link key="q" href={`/quotations/${b.quotation.id}`} className="text-primary hover:underline">{b.quotation.quote_number}</Link> : "—"],
            ]} />
            {b.notes && <div className="mt-4 whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-sm">{b.notes}</div>}
          </Section>
          <Section title="Halls reserved">
            <ul className="-my-2 divide-y">{reserved.map(({ hall: h, parts }) => (
              <li key={h.id} className="flex justify-between gap-4 py-2.5 text-sm">
                <span><span className="font-medium">{h.name}</span>
                  {parts.length > 0 && <span className="mt-0.5 block text-xs text-muted-foreground">Combined hall: {parts.sort().join(" + ")}</span>}</span>
                <span className="text-muted-foreground">{h.venue.name} · {h.capacity_seated} seated</span></li>
            ))}</ul>
          </Section>
        </div>
        <div className="space-y-6">
          <Section title="Customer" actions={<Link href={`/customers/${b.customer.id}`} className="text-xs font-medium text-primary hover:underline">Profile →</Link>}>
            <div className="font-medium">{b.customer.full_name}</div><div className="text-sm text-muted-foreground">{b.customer.mobile}{b.customer.alt_mobile && <> · Alt: {b.customer.alt_mobile}</>}</div><div className="mt-1 text-sm">{b.customer.address}</div>
          </Section>
          {photoUrl && (
            <Section title="Paper order">
              <a href={photoUrl} target="_blank" rel="noreferrer" className="block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoUrl} alt="Photo of the paper booking order" className="max-h-80 w-full rounded-lg border object-contain" />
              </a>
              <p className="mt-2 text-xs text-muted-foreground">The booking was made from this photo. Click to open it full size.</p>
            </Section>
          )}
          <Section title="Billing">
            {invoices.map((i) => (
              <Link key={i.id} href={`/invoices/${i.id}`} className="block rounded-lg border p-3 hover:border-primary">
                <div className="flex justify-between text-sm font-medium"><span>{i.invoice_number}</span><StatusBadge status={i.status} /></div>
                <div className="mt-2 flex justify-between text-xs text-muted-foreground"><span>Paid {money(i.amount_paid, loc)}</span><span>of {money(i.total, loc)}</span></div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, (Number(i.amount_paid) / Math.max(1, Number(i.total))) * 100)}%` }} /></div>
              </Link>
            ))}
          </Section>
        </div>
      </div>
    </>
  );
}
