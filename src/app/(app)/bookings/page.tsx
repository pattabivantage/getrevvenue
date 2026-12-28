import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader, StatusBadge } from "@/components/app/ui-bits";
import { DataTable, TableCard } from "@/components/app/data-table";
import { LinkButton } from "@/components/app/link-button";
import { HallFilter } from "./hall-filter";
import { dateOnly, money, SLOT_LABEL, todayIn } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Booking calendar" };

type Cell = { kind: "booking" | "hold"; id: string; date: string; slot: string; hall: string; label: string; status?: string };

export default async function BookingsPage({ searchParams }: PageProps<"/bookings">) {
  const ctx = await requireTenant();
  const sp = await searchParams;
  const loc = localeOf(ctx.tenant);
  const today = todayIn(ctx.tenant.timezone);
  const m = typeof sp.m === "string" && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : today.slice(0, 7);
  const hallFilter = typeof sp.hall === "string" ? sp.hall : "";
  const [y, mo] = m.split("-").map(Number);
  const first = new Date(Date.UTC(y, mo - 1, 1));
  const daysIn = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const start = `${m}-01`, end = `${m}-${String(daysIn).padStart(2, "0")}`;
  const shift = (n: number) => { const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };

  let bq = ctx.supabase.from("booking_halls")
    .select("event_date, slot, hall:halls!inner(id, name, branch_id), booking:bookings!inner(id, booking_number, status, total_amount, event_type, customer:customers(full_name))")
    .eq("tenant_id", ctx.tenant.id).eq("is_active", true).gte("event_date", start).lte("event_date", end).order("event_date");
  let hq = ctx.supabase.from("booking_holds").select("id, event_date, slot, expires_at, hall:halls!inner(id, name, branch_id), customer:customers(full_name)")
    .eq("tenant_id", ctx.tenant.id).eq("status", "active").gt("expires_at", new Date().toISOString()).gte("event_date", start).lte("event_date", end);
  if (ctx.branchId) { bq = bq.eq("halls.branch_id", ctx.branchId); hq = hq.eq("halls.branch_id", ctx.branchId); }
  if (hallFilter) { bq = bq.eq("hall_id", hallFilter); hq = hq.eq("hall_id", hallFilter); }
  let hallsQ = ctx.supabase.from("halls").select("id, name").eq("tenant_id", ctx.tenant.id).order("name");
  if (ctx.branchId) hallsQ = hallsQ.eq("branch_id", ctx.branchId);
  const [{ data: bh, error }, { data: holds }, { data: halls }] = await Promise.all([bq, hq, hallsQ]);
  if (error) throw new Error(error.message);

  type BH = { event_date: string; slot: string; hall: { id: string; name: string }; booking: { id: string; booking_number: string; status: string; total_amount: number; event_type: string | null; customer: { full_name: string } | null } };
  const rows = (bh ?? []) as unknown as BH[];
  const cells: Cell[] = [
    ...rows.map((r) => ({ kind: "booking" as const, id: r.booking.id, date: r.event_date, slot: r.slot, hall: r.hall.name, label: r.booking.customer?.full_name ?? "", status: r.booking.status })),
    ...((holds ?? []) as unknown as { id: string; event_date: string; slot: string; hall: { name: string }; customer: { full_name: string } | null }[])
      .map((h) => ({ kind: "hold" as const, id: h.id, date: h.event_date, slot: h.slot, hall: h.hall.name, label: h.customer?.full_name ?? "Hold" })),
  ];
  const lead = (first.getUTCDay() + 6) % 7; // Monday-first grid
  const days = Array.from({ length: lead + daysIn }, (_, i) => (i < lead ? null : `${m}-${String(i - lead + 1).padStart(2, "0")}`));
  const monthLabel = first.toLocaleString(loc.locale, { month: "long", year: "numeric", timeZone: "UTC" });
  const listRows = Object.values(Object.fromEntries(rows.map((r) => [r.booking.id, r])));
  const q = (extra: Record<string, string>) => new URLSearchParams({ ...(hallFilter ? { hall: hallFilter } : {}), ...extra }).toString();

  return (
    <>
      <PageHeader title="Booking calendar" description="Confirmed bookings and temporary holds across your halls."
        actions={<LinkButton href="/availability">New booking</LinkButton>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <LinkButton variant="outline" size="icon" href={`/bookings?${q({ m: shift(-1) })}`} aria-label="Previous month"><ChevronLeft /></LinkButton>
        <div className="min-w-40 text-center font-semibold">{monthLabel}</div>
        <LinkButton variant="outline" size="icon" href={`/bookings?${q({ m: shift(1) })}`} aria-label="Next month"><ChevronRight /></LinkButton>
        <LinkButton variant="ghost" size="sm" href={`/bookings?${q({})}`}>Today</LinkButton>
        <div className="flex-1" />
        <HallFilter halls={halls ?? []} value={hallFilter} />
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-primary" />Booking</span>
          <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm border border-dashed border-amber-500 bg-amber-100" />Hold</span>
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="grid grid-cols-7 border-b bg-muted/40 text-center text-xs font-medium text-muted-foreground">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-2">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d, i) => {
            const items = d ? cells.filter((c) => c.date === d) : [];
            return (
              <div key={i} className={cn("min-h-28 border-b border-r p-1.5 [&:nth-child(7n)]:border-r-0", !d && "bg-muted/20", d && d < today && "bg-muted/10")}>
                {d && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className={cn("grid size-6 place-items-center rounded-full text-xs tabular", d === today ? "bg-primary font-semibold text-primary-foreground" : "text-muted-foreground")}>{Number(d.slice(8))}</span>
                      {d >= today && <Link href={`/availability?date=${d}`} className="text-[10px] text-muted-foreground/50 hover:text-primary">+ check</Link>}
                    </div>
                    <div className="mt-1 space-y-1">
                      {items.slice(0, 4).map((c, n) => c.kind === "booking" ? (
                        <Link key={n} href={`/bookings/${c.id}`} title={`${c.hall} · ${SLOT_LABEL[c.slot]} · ${c.label}`}
                          className="block truncate rounded bg-primary px-1.5 py-0.5 text-[11px] font-medium text-white hover:bg-primary/90">
                          {c.slot === "full_day" ? "●" : c.slot === "morning" ? "◐" : "◑"} {c.hall}
                        </Link>
                      ) : (
                        <div key={n} title={`Hold · ${c.hall} · ${SLOT_LABEL[c.slot]} · ${c.label}`} className="truncate rounded border border-dashed border-amber-500 bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800">Hold · {c.hall}</div>
                      ))}
                      {items.length > 4 && <div className="px-1 text-[11px] text-muted-foreground">+{items.length - 4} more</div>}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <h2 className="mb-3 mt-8 text-sm font-semibold">Bookings in {monthLabel}</h2>
      <TableCard>
        <DataTable<BH> rows={listRows} href={(r) => `/bookings/${r.booking.id}`}
          columns={[
            { header: "Booking", cell: (r) => r.booking.booking_number },
            { header: "Date", cell: (r) => `${dateOnly(r.event_date, loc)} · ${SLOT_LABEL[r.slot]}` },
            { header: "Customer", cell: (r) => r.booking.customer?.full_name },
            { header: "Hall", cell: (r) => r.hall.name },
            { header: "Event", cell: (r) => r.booking.event_type ?? "—" },
            { header: "Value", align: "right", cell: (r) => money(r.booking.total_amount, loc) },
            { header: "Status", cell: (r) => <StatusBadge status={r.booking.status} /> },
          ]} />
      </TableCard>
    </>
  );
}
