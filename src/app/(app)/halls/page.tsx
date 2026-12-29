import { DoorOpen } from "lucide-react";
import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader, StatusBadge, EmptyState } from "@/components/app/ui-bits";
import { DataTable, TableCard } from "@/components/app/data-table";
import { ListToolbar } from "@/components/app/list-controls";
import { CombinedHallForm, HallForm } from "@/components/app/setup-forms";
import { can } from "@/lib/permissions";
import { money, titleCase } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { searchTerm, str } from "@/components/app/pagination";

export const metadata = { title: "Halls" };
type Row = { id: string; venue_id: string; name: string; hall_type: string; capacity_seated: number; capacity_floating: number; price_full_day: number; price_half_day: number; amenities: string[]; price_bands: { hours: number; price: number }[]; is_active: boolean; is_combined: boolean; venue: { name: string } | null; branch: { name: string } | null; parts: { component_hall_id: string }[] };

export default async function HallsPage({ searchParams }: PageProps<"/halls">) {
  const ctx = await requireTenant();
  const sp = await searchParams;
  const loc = localeOf(ctx.tenant);
  const q = searchTerm(str(sp.q));
  const venueId = str(sp.venue);
  let query = ctx.supabase.from("halls").select("id, venue_id, name, hall_type, capacity_seated, capacity_floating, price_full_day, price_half_day, amenities, price_bands, is_active, is_combined, venue:venues(name), branch:branches(name), parts:hall_components!hall_components_combined_fkey(component_hall_id)").eq("tenant_id", ctx.tenant.id).order("name");
  if (ctx.branchId) query = query.eq("branch_id", ctx.branchId);
  if (q) query = query.ilike("name", `%${q}%`);
  if (venueId) query = query.eq("venue_id", venueId);
  let allQ = ctx.supabase.from("halls").select("id, name, venue_id, capacity_seated, capacity_floating, price_full_day, price_half_day, venue:venues(name)").eq("tenant_id", ctx.tenant.id).eq("is_combined", false).order("name");
  if (ctx.branchId) allQ = allQ.eq("branch_id", ctx.branchId);
  const [{ data, error }, { data: venues }, { data: allPhysical }] = await Promise.all([
    query, ctx.supabase.from("venues").select("id, name, branch:branches(name)").eq("tenant_id", ctx.tenant.id).order("name"), allQ,
  ]);
  if (error) throw new Error(error.message);
  const physical = ((allPhysical ?? []) as unknown as { id: string; name: string; venue_id: string; capacity_seated: number; capacity_floating: number; price_full_day: number; price_half_day: number; venue: { name: string } | null }[])
    .map((h) => ({ ...h, venue: h.venue?.name ?? "" }));
  const nameOf = Object.fromEntries(physical.map((h) => [h.id, h.name]));
  const rows = (data ?? []) as unknown as Row[];
  const singles = rows.filter((r) => !r.is_combined);
  const combos = rows.filter((r) => r.is_combined);
  const bandsCell = (r: Row) => r.price_bands.length
    ? <div className="space-y-0.5 text-xs">{r.price_bands.map((b) => <div key={b.hours} className="whitespace-nowrap">≤ {b.hours} h · {money(b.price, loc)}</div>)}</div>
    : <span className="text-xs text-muted-foreground">—</span>;
  const comboOf = (id: string) => combos.filter((c) => c.parts.some((p) => p.component_hall_id === id)).map((c) => c.name);
  const venueOpts = ((venues ?? []) as unknown as { id: string; name: string; branch: { name: string } }[]).map((v) => ({ id: v.id, name: v.name, branch: v.branch?.name ?? "" }));
  const manage = can(ctx.role, "manage");
  return (
    <>
      <PageHeader title="Halls" description="The bookable spaces, with capacity and pricing per slot."
        actions={manage && venueOpts.length ? <div className="flex gap-2">{physical.length > 1 && <CombinedHallForm halls={physical} currency={ctx.tenant.currency} />}<HallForm venues={venueOpts} currency={ctx.tenant.currency} /></div> : undefined} />
      <TableCard>
        <ListToolbar placeholder="Search halls" filters={[{ param: "venue", label: "Venue", options: venueOpts.map((v) => ({ value: v.id, label: v.name })) }]} />
        <DataTable<Row> rows={singles} empty={<EmptyState icon={DoorOpen} title="No halls" description="Add a venue first, then its halls." />}
          columns={[
            { header: "Hall", cell: (r) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-muted-foreground">{r.amenities.slice(0, 4).join(" · ")}</div>
              {comboOf(r.id).length > 0 && <div className="mt-1 text-xs text-muted-foreground">Part of {comboOf(r.id).join(", ")}</div>}</div> },
            { header: "Venue", cell: (r) => <div><div>{r.venue?.name}</div><div className="text-xs text-muted-foreground">{r.branch?.name}</div></div> },
            { header: "Type", cell: (r) => titleCase(r.hall_type) },
            { header: "Capacity", align: "right", cell: (r) => `${r.capacity_seated} / ${r.capacity_floating}` },
            { header: "Full day", align: "right", cell: (r) => money(r.price_full_day, loc) },
            { header: "Half day", align: "right", cell: (r) => money(r.price_half_day, loc) },
            { header: "Hour bands", cell: (r: Row) => bandsCell(r) },
            { header: "Status", cell: (r) => <StatusBadge status={r.is_active ? "active" : "suspended"} /> },
            ...(manage ? [{ header: "", cell: (r: Row) => <HallForm venues={venueOpts} currency={ctx.tenant.currency} initial={r} /> }] : []),
          ]} />
      </TableCard>
      {combos.length > 0 && (
        <>
          <h2 className="mb-1 mt-8 text-sm font-semibold">Combined halls</h2>
          <p className="mb-3 text-sm text-muted-foreground">Halls sold together as one. Booking one reserves all its halls; it is unavailable whenever any of them is booked or on hold.</p>
          <TableCard>
            <DataTable<Row> rows={combos}
              columns={[
                { header: "Combined hall", cell: (r) => <div><div className="font-medium">{r.name}</div>
                  <div className="mt-1 flex flex-wrap gap-1">{r.parts.map((p) => <Badge key={p.component_hall_id} variant="secondary">{nameOf[p.component_hall_id] ?? "—"}</Badge>)}</div></div> },
                { header: "Venue", cell: (r) => <div><div>{r.venue?.name}</div><div className="text-xs text-muted-foreground">{r.branch?.name}</div></div> },
                { header: "Capacity", align: "right", cell: (r) => `${r.capacity_seated} / ${r.capacity_floating}` },
                { header: "Full day", align: "right", cell: (r) => money(r.price_full_day, loc) },
                { header: "Half day", align: "right", cell: (r) => money(r.price_half_day, loc) },
                { header: "Hour bands", cell: (r: Row) => bandsCell(r) },
                { header: "Status", cell: (r) => <StatusBadge status={r.is_active ? "active" : "suspended"} /> },
                ...(manage ? [{ header: "", cell: (r: Row) => <CombinedHallForm halls={physical} currency={ctx.tenant.currency}
                  initial={{ ...r, component_ids: r.parts.map((p) => p.component_hall_id) }} /> }] : []),
              ]} />
          </TableCard>
        </>
      )}
    </>
  );
}
