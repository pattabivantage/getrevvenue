import Link from "next/link";
import { requireCapability, localeOf } from "@/lib/context";
import { PageHeader } from "@/components/app/ui-bits";
import { todayIn } from "@/lib/format";
import { BookingBuilder } from "./builder";

export const metadata = { title: "New booking" };

/** Direct booking: pick a time (named slot or any hours), halls and customer, then confirm and invoice in one step. */
export default async function NewBookingPage({ searchParams }: PageProps<"/bookings/new">) {
  const ctx = await requireCapability("sales");
  const sp = await searchParams;
  const today = todayIn(ctx.tenant.timezone);
  const { data: slots } = await ctx.supabase.from("time_slots").select("id, name, start_min, end_min, price_basis")
    .eq("tenant_id", ctx.tenant.id).eq("is_active", true).order("sort_order");
  const date = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) && sp.date >= today ? sp.date : "";
  const t = ctx.tenant;
  return (
    <>
      <PageHeader eyebrow={<Link href="/bookings" className="hover:underline">Bookings</Link>} title="New booking"
        description="Book a hall directly for a named slot or any hours. Confirming reserves the hall and issues the invoice. No enquiry needed." />
      <BookingBuilder loc={localeOf(t)} today={today} branches={ctx.branches} defaultBranch={ctx.branchId}
        slots={slots ?? []} bufferMinutes={t.booking_buffer_minutes}
        tax={{ components: t.tax_components, inclusive: t.prices_include_tax, label: t.tax_label }}
        initial={{ date, hall: typeof sp.hall === "string" ? sp.hall : "" }} />
    </>
  );
}
