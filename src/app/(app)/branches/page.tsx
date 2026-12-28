import { Landmark } from "lucide-react";
import { requireTenant } from "@/lib/context";
import { PageHeader, StatusBadge, EmptyState } from "@/components/app/ui-bits";
import { DataTable, TableCard } from "@/components/app/data-table";
import { BranchForm } from "@/components/app/setup-forms";
import { can } from "@/lib/permissions";

export const metadata = { title: "Branches" };
type Row = { id: string; name: string; code: string | null; city: string | null; state: string | null; country: string | null; address: string | null; phone: string | null; email: string | null; is_active: boolean; venues: { count: number }[]; halls: { count: number }[] };

export default async function BranchesPage() {
  const ctx = await requireTenant();
  const { data, error } = await ctx.supabase.from("branches").select("id, name, code, city, state, country, address, phone, email, is_active, venues(count), halls(count)").eq("tenant_id", ctx.tenant.id).order("name");
  if (error) throw new Error(error.message);
  const admin = can(ctx.role, "admin");
  return (
    <>
      <PageHeader title="Branches" description="Locations that run your venues." actions={admin ? <BranchForm /> : undefined} />
      <TableCard>
        <DataTable<Row> rows={(data ?? []) as Row[]} empty={<EmptyState icon={Landmark} title="No branches yet" />}
          columns={[
            { header: "Branch", cell: (r) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-muted-foreground">{r.address}</div></div> },
            { header: "Code", cell: (r) => r.code ?? "—" },
            { header: "City", cell: (r) => [r.city, r.state].filter(Boolean).join(", ") || "—" },
            { header: "Phone", cell: (r) => r.phone ?? "—" },
            { header: "Venues", align: "right", cell: (r) => r.venues[0]?.count ?? 0 },
            { header: "Halls", align: "right", cell: (r) => r.halls[0]?.count ?? 0 },
            { header: "Status", cell: (r) => <StatusBadge status={r.is_active ? "active" : "suspended"} /> },
            ...(admin ? [{ header: "", cell: (r: Row) => <BranchForm initial={r as never} /> }] : []),
          ]} />
      </TableCard>
    </>
  );
}
