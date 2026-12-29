import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader, StatusBadge } from "@/components/app/ui-bits";
import { DataTable, TableCard } from "@/components/app/data-table";
import { LinkButton } from "@/components/app/link-button";
import { HallFilter } from "./hall-filter";
import { dateOnly, dateTime, minToTime, money, timeRange, todayIn, whenLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Booking calendar" };

type Hall = { id: string; name: string; is_combined: boolean; is_active: boolean; venue: { name: string } | null; parts: { component_hall_id: string }[] };
type BH = {
  event_date: string; slot: string; start_min: number; end_min: number; hall_id: string; sold_as_hall_id: string | null;
  booking: { id: string; booking_number: string; status: string; total_amount: number; event_type: string | null; guest_count: number | null; created_at: string; slot: string; slot_label: string | null; start_min: number; end_min: number; customer: { full_name: string } | null };
};
type Hold = { id: string; event_date: string; slot: string; start_min: number; end_min: number; hall_id: string; customer: { full_name: string } | null };
/** One booking (or hold) of one hall as sold, with the physical halls it occupies and its time on the day. */
type Entry = { kind: "booking" | "hold"; id: string; date: string; start: number; end: number; hall: string; units: string[]; label: string; number?: string };
/** How an entry looks from the hall being viewed: its own booking, or one that only blocks it. */
type Tone = "booking" | "hold" | "blocked";


export default async function BookingsPage({ searchParams }: PageProps<"/bookings">) {
  const ctx = await requireTenant();
  const sp = await searchParams;
  const loc = localeOf(ctx.tenant);
  const today = todayIn(ctx.tenant.timezone);
  const m = typeof sp.m === "string" && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : today.slice(0, 7);
  const view = sp.view === "halls" ? "halls" : "month";
  const [y, mo] = m.split("-").map(Number);
  const first = new Date(Date.UTC(y, mo - 1, 1));
  const daysIn = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const start = `${m}-01`, end = `${m}-${String(daysIn).padStart(2, "0")}`;
  const shift = (n: number) => { const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };

  let hallsQ = ctx.supabase.from("halls").select("id, name, is_combined, is_active, venue:venues(name), parts:hall_components!hall_components_combined_fkey(component_hall_id)")
    .eq("tenant_id", ctx.tenant.id).order("name");
  if (ctx.branchId) hallsQ = hallsQ.eq("branch_id", ctx.branchId);
  const bq = ctx.supabase.from("booking_halls")
    .select("event_date, slot, start_min, end_min, hall_id, sold_as_hall_id, booking:bookings!inner(id, booking_number, status, total_amount, event_type, guest_count, created_at, slot, slot_label, start_min, end_min, customer:customers(full_name))")
    .eq("tenant_id", ctx.tenant.id).eq("is_active", true).gte("event_date", start).lte("event_date", end).order("event_date");
  const hq = ctx.supabase.from("booking_holds").select("id, event_date, slot, start_min, end_min, hall_id, customer:customers(full_name)")
    .eq("tenant_id", ctx.tenant.id).eq("status", "active").gt("expires_at", new Date().toISOString()).gte("event_date", start).lte("event_date", end);
  const slotsQ = ctx.supabase.from("time_slots").select("start_min, end_min, legacy_key").eq("tenant_id", ctx.tenant.id).not("legacy_key", "is", null);
  const [{ data: hallRows, error: hErr }, { data: bh, error }, { data: holdRows }, { data: legacySlots }] = await Promise.all([hallsQ, bq, hq, slotsQ]);
  if (error || hErr) throw new Error((error ?? hErr)!.message);

  // ---- hall model: every hall resolves to the physical halls ("units") behind it
  const halls = (hallRows ?? []) as unknown as Hall[];
  const hallById = new Map(halls.map((h) => [h.id, h]));
  const unitsOf = (id: string) => { const h = hallById.get(id); return h?.is_combined ? h.parts.map((p) => p.component_hall_id) : [id]; };
  const nameOf = (id: string) => hallById.get(id)?.name ?? "Hall";
  const includes = (h: Hall) => h.parts.map((p) => nameOf(p.component_hall_id)).sort().join(" + ");
  const overlaps = (a: string[], b: string[]) => a.some((x) => b.includes(x));

  // ---- entries: a combined booking is several booking_halls rows; show it once, as sold
  const rows = ((bh ?? []) as unknown as BH[]).filter((r) => hallById.has(r.hall_id)); // branch scope
  const grouped = new Map<string, Entry>();
  for (const r of rows) {
    const shown = r.sold_as_hall_id ?? r.hall_id;
    const key = `${r.booking.id}|${shown}`;
    const e = grouped.get(key) ?? { kind: "booking" as const, id: r.booking.id, date: r.event_date, start: r.start_min, end: r.end_min, hall: shown, units: [], label: r.booking.customer?.full_name ?? "", number: r.booking.booking_number };
    e.units.push(r.hall_id);
    grouped.set(key, e);
  }
  const entries: Entry[] = [
    ...grouped.values(),
    ...((holdRows ?? []) as unknown as Hold[]).filter((h) => hallById.has(h.hall_id))
      .map((h) => ({ kind: "hold" as const, id: h.id, date: h.event_date, start: h.start_min, end: h.end_min, hall: h.hall_id, units: unitsOf(h.hall_id), label: h.customer?.full_name ?? "Hold" })),
  ];

  // ---- filter: a hall's calendar includes everything that occupies any of its physical halls
  const hallFilter = typeof sp.hall === "string" && hallById.has(sp.hall) ? sp.hall : "";
  const toneFor = (e: Entry, viewer: string | null): Tone => {
    if (!viewer || e.hall === viewer) return e.kind;
    const v = hallById.get(viewer);
    // Viewing a physical hall: a combined booking that includes it really uses it.
    if (v && !v.is_combined && e.units.includes(viewer)) return e.kind;
    return "blocked";
  };
  const chipText = (e: Entry, viewer: string | null) => {
    const tone = toneFor(e, viewer);
    const h = hallById.get(e.hall);
    if (tone === "blocked") return `Blocked · ${nameOf(e.hall)} ${e.kind === "hold" ? "on hold" : "booked"}`;
    const name = viewer && h?.is_combined && e.hall !== viewer ? `${h.name} (incl. ${nameOf(viewer)})` : nameOf(e.hall);
    return e.kind === "hold" ? `Hold · ${name}` : name;
  };
  const visible = hallFilter ? entries.filter((e) => overlaps(e.units, unitsOf(hallFilter))) : entries;

  // ---- month grid
  const lead = (first.getUTCDay() + 6) % 7; // Monday-first grid
  const days = Array.from({ length: lead + daysIn }, (_, i) => (i < lead ? null : `${m}-${String(i - lead + 1).padStart(2, "0")}`));
  const monthDays = Array.from({ length: daysIn }, (_, i) => `${m}-${String(i + 1).padStart(2, "0")}`);
  const monthLabel = first.toLocaleString(loc.locale, { month: "long", year: "numeric", timeZone: "UTC" });
  const q = (extra: Record<string, string>) => new URLSearchParams({ ...(hallFilter ? { hall: hallFilter } : {}), ...(view === "halls" ? { view } : {}), ...extra }).toString();
  const order = (e: Entry) => e.start;
  // The by-hall view splits each day in two at the end of the business's morning slot.
  const split = (legacySlots ?? []).find((s) => s.legacy_key === "morning")?.end_min ?? 15 * 60;
  const inHalf = (e: Entry, half: "morning" | "evening") => (half === "morning" ? e.start < split : e.end > split);

  // ---- hall-by-day rows: physical halls by venue, then combined halls
  const timelineHalls = halls
    .filter((h) => h.is_active || entries.some((e) => e.hall === h.id || e.units.includes(h.id)))
    .filter((h) => !hallFilter || overlaps(unitsOf(h.id), unitsOf(hallFilter)))
    .sort((a, b) => Number(a.is_combined) - Number(b.is_combined) || (a.venue?.name ?? "").localeCompare(b.venue?.name ?? "") || a.name.localeCompare(b.name));
  const cellFor = (hallId: string, date: string, half: "morning" | "evening") => {
    const hits = entries.filter((e) => e.date === date && inHalf(e, half) && overlaps(e.units, unitsOf(hallId)));
    const rank: Record<Tone, number> = { booking: 0, hold: 1, blocked: 2 };
    return hits.map((e) => ({ e, tone: toneFor(e, hallId) })).sort((a, b) => rank[a.tone] - rank[b.tone])[0];
  };

  // ---- list: one row per booking, halls named as sold
  const listRows = Object.values(rows.reduce<Record<string, BH & { names: string[] }>>((acc, r) => {
    const name = nameOf(r.sold_as_hall_id ?? r.hall_id);
    acc[r.booking.id] ??= { ...r, names: [] };
    if (!acc[r.booking.id].names.includes(name)) acc[r.booking.id].names.push(name);
    return acc;
  }, {})).filter((r) => !hallFilter || visible.some((e) => e.kind === "booking" && e.id === r.booking.id));

  const toneClass: Record<Tone, string> = {
    booking: "bg-primary text-white hover:bg-primary/90",
    hold: "border border-dashed border-amber-500 bg-amber-50 text-amber-800",
    blocked: "bg-[repeating-linear-gradient(135deg,var(--color-muted)_0_4px,transparent_4px_8px)] border border-border text-muted-foreground",
  };

  return (
    <>
      <PageHeader title="Booking calendar" description="Confirmed bookings and temporary holds across your halls."
        actions={<LinkButton href="/bookings/new">New booking</LinkButton>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <LinkButton variant="outline" size="icon" href={`/bookings?${q({ m: shift(-1) })}`} aria-label="Previous month"><ChevronLeft /></LinkButton>
        <div className="min-w-40 text-center font-semibold">{monthLabel}</div>
        <LinkButton variant="outline" size="icon" href={`/bookings?${q({ m: shift(1) })}`} aria-label="Next month"><ChevronRight /></LinkButton>
        <LinkButton variant="ghost" size="sm" href={`/bookings?${q({})}`}>Today</LinkButton>
        <div className="ml-2 inline-flex rounded-lg border p-0.5 text-xs font-medium">
          <Link href={`/bookings?${new URLSearchParams({ m, ...(hallFilter ? { hall: hallFilter } : {}) })}`}
            className={cn("rounded-md px-2.5 py-1", view === "month" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>Month</Link>
          <Link href={`/bookings?${new URLSearchParams({ m, view: "halls", ...(hallFilter ? { hall: hallFilter } : {}) })}`}
            className={cn("rounded-md px-2.5 py-1", view === "halls" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>By hall</Link>
        </div>
        <div className="flex-1" />
        <HallFilter halls={halls.map((h) => ({ id: h.id, name: h.name, is_combined: h.is_combined, includes: h.is_combined ? includes(h) : undefined }))} value={hallFilter} />
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-primary" />Booking</span>
          <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm border border-dashed border-amber-500 bg-amber-100" />Hold</span>
          {(hallFilter || view === "halls") && halls.some((h) => h.is_combined) &&
            <span className="flex items-center gap-1" title="Not bookable because a hall it shares is booked or on hold"><span className={cn("size-2.5 rounded-sm", toneClass.blocked)} />Blocked</span>}
        </div>
      </div>

      {view === "month" ? (
        <div className="overflow-hidden rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <div className="grid grid-cols-7 border-b bg-muted/40 text-center text-xs font-medium text-muted-foreground">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-2">{d}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d, i) => {
              const items = d ? visible.filter((c) => c.date === d).sort((a, b) => order(a) - order(b)) : [];
              return (
                <div key={i} className={cn("min-h-28 border-b border-r p-1.5 [&:nth-child(7n)]:border-r-0", !d && "bg-muted/20", d && d < today && "bg-muted/10")}>
                  {d && (
                    <>
                      <div className="flex items-center justify-between">
                        <span className={cn("grid size-6 place-items-center rounded-full text-xs tabular", d === today ? "bg-primary font-semibold text-primary-foreground" : "text-muted-foreground")}>{Number(d.slice(8))}</span>
                        {d >= today && <Link href={`/bookings/new?date=${d}${hallFilter ? `&hall=${hallFilter}` : ""}`} className="text-[10px] text-muted-foreground/50 hover:text-primary">+ book</Link>}
                      </div>
                      <div className="mt-1 space-y-1">
                        {items.slice(0, 4).map((c, n) => {
                          const tone = toneFor(c, hallFilter || null);
                          const text = chipText(c, hallFilter || null);
                          const h = hallById.get(c.hall);
                          const title = `${text} · ${timeRange(c.start, c.end)} · ${c.label}${h?.is_combined ? ` · ${includes(h)}` : ""}`;
                          const cls = cn("block truncate rounded px-1.5 py-0.5 text-[11px] font-medium", toneClass[tone]);
                          return c.kind === "booking"
                            ? <Link key={n} href={`/bookings/${c.id}`} title={title} className={cls}><span className="tabular opacity-80">{minToTime(c.start)}</span> {text}</Link>
                            : <div key={n} title={title} className={cn(cls, "font-normal")}><span className="tabular opacity-80">{minToTime(c.start)}</span> {text}</div>;
                        })}
                        {items.length > 4 && <div className="px-1 text-[11px] text-muted-foreground">+{items.length - 4} more</div>}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-muted/40 text-muted-foreground">
                <th className="sticky left-0 z-10 min-w-44 border-b bg-muted px-3 py-2 text-left font-medium">Hall</th>
                {monthDays.map((d) => {
                  const dow = new Date(d + "T00:00:00Z").getUTCDay();
                  return (
                    <th key={d} className={cn("min-w-8 border-b border-l px-0 py-1 text-center font-medium tabular", (dow === 0 || dow === 6) && "bg-muted/60", d === today && "text-primary")}>
                      <div className="text-[10px] font-normal">{"SMTWTFS"[dow]}</div>{Number(d.slice(8))}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {timelineHalls.length === 0 && <tr><td colSpan={daysIn + 1} className="p-6 text-center text-muted-foreground">No halls to show.</td></tr>}
              {timelineHalls.map((h, idx) => (
                <tr key={h.id} className={cn(h.is_combined && !timelineHalls[idx - 1]?.is_combined && "border-t-2 border-t-border")}>
                  <th scope="row" className={cn("sticky left-0 z-10 border-b bg-card px-3 py-1.5 text-left font-normal", h.id === hallFilter && "bg-primary/5")}>
                    <Link href={`/bookings?${new URLSearchParams({ m, view: "halls", hall: h.id })}`} className="font-medium hover:text-primary">{h.name}</Link>
                    <div className="text-[11px] text-muted-foreground">{h.is_combined ? includes(h) : h.venue?.name}</div>
                  </th>
                  {monthDays.map((d) => (
                    <td key={d} className={cn("border-b border-l p-0.5", d < today && "bg-muted/10")}>
                      <div className="grid h-9 grid-rows-2 gap-px">
                        {(["morning", "evening"] as const).map((half) => {
                          const hit = cellFor(h.id, d, half);
                          if (!hit) return <div key={half} />;
                          const text = chipText(hit.e, h.id);
                          const title = `${dateOnly(d, loc)} · ${timeRange(hit.e.start, hit.e.end)} · ${text}${hit.e.number ? ` · ${hit.e.number}` : ""} · ${hit.e.label}`;
                          const cls = cn("block rounded-[3px]", toneClass[hit.tone]);
                          return hit.e.kind === "booking"
                            ? <Link key={half} href={`/bookings/${hit.e.id}`} title={title} aria-label={title} className={cls} />
                            : <div key={half} title={title} aria-label={title} className={cls} />;
                        })}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t px-3 py-2 text-[11px] text-muted-foreground">Each day shows before {minToTime(split)} (top) and after (bottom). Click a booking to open it, or a hall name to focus on that hall and the halls it shares space with.</div>
        </div>
      )}

      <h2 className="mb-3 mt-8 text-sm font-semibold">Bookings in {monthLabel}{hallFilter ? ` · ${nameOf(hallFilter)}` : ""}</h2>
      <TableCard>
        <DataTable<(typeof listRows)[number]> rows={listRows} href={(r) => `/bookings/${r.booking.id}`}
          columns={[
            { header: "Booking", cell: (r) => r.booking.booking_number },
            { header: "Date", cell: (r) => <div><div>{dateOnly(r.event_date, loc)}</div><div className="text-xs text-muted-foreground">{whenLabel(r.booking)}</div></div> },
            { header: "Customer", cell: (r) => r.booking.customer?.full_name },
            { header: "Hall", cell: (r) => r.names.join(", ") },
            { header: "Event", cell: (r) => <div><div>{r.booking.event_type ?? "—"}</div>{r.booking.guest_count != null && <div className="text-xs text-muted-foreground">{r.booking.guest_count} pax</div>}</div> },
            { header: "Value", align: "right", cell: (r) => money(r.booking.total_amount, loc) },
            { header: "Status", cell: (r) => <StatusBadge status={r.booking.status} /> },
            { header: "Booked on", cell: (r) => <span className="whitespace-nowrap text-xs text-muted-foreground">{dateTime(r.booking.created_at, loc)}</span> },
          ]} />
      </TableCard>
    </>
  );
}
