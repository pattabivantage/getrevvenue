import { Building2 } from "lucide-react";
import { requireTenant } from "@/lib/context";
import { PageHeader, StatusBadge, EmptyState } from "@/components/app/ui-bits";
import { DataTable, TableCard } from "@/components/app/data-table";
import { VenueForm } from "@/components/app/setup-forms";
import { can } from "@/lib/permissions";
import { titleCase } from "@/lib/format";

export const metadata = { title: "Venues" };
type Row = { id: string; branch_id: string; name: string; venue_type: string; address: string | null; description: string | null; is_active: boolean; branch: { name: string } | null; halls: { count: number }[] };

export default async function VenuesPage() {
  const ctx = await requireTenant();
  let q = ctx.supabase.from("venues").select("id, branch_id, name, venue_type, address, description, is_active, branch:branches(name), halls(count)").eq("tenant_id", ctx.tenant.id).order("name");
  if (ctx.branchId) q = q.eq("branch_id", ctx.branchId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const manage = can(ctx.role, "manage");
  return (
    <>
      <PageHeader title="Venues" description="Properties within each branch — marriage halls, convention centres, lawns and more."
        actions={manage && ctx.branches.length ? <VenueForm branches={ctx.branches} /> : undefined} />
      <TableCard>
        <DataTable<Row> rows={(data ?? []) as unknown as Row[]} empty={<EmptyState icon={Building2} title="No venues yet" description="Add a branch first, then its venues." />}
          columns={[
            { header: "Venue", cell: (r) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-muted-foreground">{r.description}</div></div> },
            { header: "Type", cell: (r) => titleCase(r.venue_type) },
            { header: "Branch", cell: (r) => r.branch?.name },
            { header: "Halls", align: "right", cell: (r) => r.halls[0]?.count ?? 0 },
            { header: "Status", cell: (r) => <StatusBadge status={r.is_active ? "active" : "suspended"} /> },
            ...(manage ? [{ header: "", cell: (r: Row) => <VenueForm branches={ctx.branches} initial={{ id: r.id, branch_id: r.branch_id, name: r.name, venue_type: r.venue_type, address: r.address ?? "", description: r.description ?? "", is_active: r.is_active }} /> }] : []),
          ]} />
      </TableCard>
    </>
  );
}
