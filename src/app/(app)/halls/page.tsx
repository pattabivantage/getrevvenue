import { DoorOpen } from "lucide-react";
import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader, StatusBadge, EmptyState } from "@/components/app/ui-bits";
import { DataTable, TableCard } from "@/components/app/data-table";
import { ListToolbar } from "@/components/app/list-controls";
import { HallForm } from "@/components/app/setup-forms";
import { can } from "@/lib/permissions";
import { money, titleCase } from "@/lib/format";
import { searchTerm, str } from "@/components/app/pagination";

export const metadata = { title: "Halls" };
type Row = { id: string; venue_id: string; name: string; hall_type: string; capacity_seated: number; capacity_floating: number; price_full_day: number; price_half_day: number; amenities: string[]; is_active: boolean; venue: { name: string } | null; branch: { name: string } | null };

export default async function HallsPage({ searchParams }: PageProps<"/halls">) {
  const ctx = await requireTenant();
  const sp = await searchParams;
  const loc = localeOf(ctx.tenant);
  const q = searchTerm(str(sp.q));
  const venueId = str(sp.venue);
  let query = ctx.supabase.from("halls").select("id, venue_id, name, hall_type, capacity_seated, capacity_floating, price_full_day, price_half_day, amenities, is_active, venue:venues(name), branch:branches(name)").eq("tenant_id", ctx.tenant.id).order("name");
  if (ctx.branchId) query = query.eq("branch_id", ctx.branchId);
  if (q) query = query.ilike("name", `%${q}%`);
  if (venueId) query = query.eq("venue_id", venueId);
  const [{ data, error }, { data: venues }] = await Promise.all([
    query, ctx.supabase.from("venues").select("id, name, branch:branches(name)").eq("tenant_id", ctx.tenant.id).order("name"),
  ]);
  if (error) throw new Error(error.message);
  const venueOpts = ((venues ?? []) as unknown as { id: string; name: string; branch: { name: string } }[]).map((v) => ({ id: v.id, name: v.name, branch: v.branch?.name ?? "" }));
  const manage = can(ctx.role, "manage");
  return (
    <>
      <PageHeader title="Halls" description="The bookable spaces, with capacity and pricing per slot."
        actions={manage && venueOpts.length ? <HallForm venues={venueOpts} currency={ctx.tenant.currency} /> : undefined} />
      <TableCard>
        <ListToolbar placeholder="Search halls" filters={[{ param: "venue", label: "Venue", options: venueOpts.map((v) => ({ value: v.id, label: v.name })) }]} />
        <DataTable<Row> rows={(data ?? []) as unknown as Row[]} empty={<EmptyState icon={DoorOpen} title="No halls" description="Add a venue first, then its halls." />}
          columns={[
            { header: "Hall", cell: (r) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-muted-foreground">{r.amenities.slice(0, 4).join(" · ")}</div></div> },
            { header: "Venue", cell: (r) => <div><div>{r.venue?.name}</div><div className="text-xs text-muted-foreground">{r.branch?.name}</div></div> },
            { header: "Type", cell: (r) => titleCase(r.hall_type) },
            { header: "Capacity", align: "right", cell: (r) => `${r.capacity_seated} / ${r.capacity_floating}` },
            { header: "Full day", align: "right", cell: (r) => money(r.price_full_day, loc) },
            { header: "Half day", align: "right", cell: (r) => money(r.price_half_day, loc) },
            { header: "Status", cell: (r) => <StatusBadge status={r.is_active ? "active" : "suspended"} /> },
            ...(manage ? [{ header: "", cell: (r: Row) => <HallForm venues={venueOpts} currency={ctx.tenant.currency} initial={r} /> }] : []),
          ]} />
      </TableCard>
    </>
  );
}
