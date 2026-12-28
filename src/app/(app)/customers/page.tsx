import { Users } from "lucide-react";
import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader, EmptyState } from "@/components/app/ui-bits";
import { DataTable, TableCard } from "@/components/app/data-table";
import { ListToolbar } from "@/components/app/list-controls";
import { Pagination, pageRange, searchTerm, str } from "@/components/app/pagination";
import { CustomerFormDialog } from "@/components/app/customer-form";
import { dateOnly } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata = { title: "Customers" };
type Row = { id: string; full_name: string; mobile: string; email: string | null; city: string | null; created_at: string; enquiries: { count: number }[]; bookings: { count: number }[] };

export default async function CustomersPage({ searchParams }: PageProps<"/customers">) {
  const ctx = await requireTenant();
  const sp = await searchParams;
  const loc = localeOf(ctx.tenant);
  const { page, from, to } = pageRange(sp);
  const q = searchTerm(str(sp.q));
  const city = str(sp.city);
  let query = ctx.supabase.from("customers").select("id, full_name, mobile, email, city, created_at, enquiries(count), bookings(count)", { count: "exact" })
    .eq("tenant_id", ctx.tenant.id).order("created_at", { ascending: false }).range(from, to);
  if (q) query = query.or(`full_name.ilike.%${q}%,mobile.ilike.%${q}%,email.ilike.%${q}%`);
  if (city) query = query.eq("city", city);
  const [{ data, count, error }, { data: cities }] = await Promise.all([
    query, ctx.supabase.from("customers").select("city").eq("tenant_id", ctx.tenant.id).not("city", "is", null),
  ]);
  if (error) throw new Error(error.message);
  const cityOptions = [...new Set((cities ?? []).map((c) => c.city as string))].sort().map((c) => ({ value: c, label: c }));
  return (
    <>
      <PageHeader title="Customers" description="Everyone who has enquired or booked with you." actions={can(ctx.role, "sales") ? <CustomerFormDialog /> : undefined} />
      <TableCard>
        <ListToolbar placeholder="Search name, mobile or email" filters={[{ param: "city", label: "City", options: cityOptions }]} />
        <DataTable<Row> rows={(data ?? []) as Row[]} href={(r) => `/customers/${r.id}`} empty={<EmptyState icon={Users} title="No customers found" />}
          columns={[
            { header: "Name", cell: (r) => r.full_name },
            { header: "Mobile", cell: (r) => r.mobile },
            { header: "Email", cell: (r) => <span className="text-muted-foreground">{r.email ?? "—"}</span> },
            { header: "City", cell: (r) => r.city ?? "—" },
            { header: "Enquiries", align: "right", cell: (r) => r.enquiries[0]?.count ?? 0 },
            { header: "Bookings", align: "right", cell: (r) => r.bookings[0]?.count ?? 0 },
            { header: "Since", cell: (r) => dateOnly(r.created_at, loc) },
          ]} />
        <Pagination page={page} total={count ?? 0} basePath="/customers" sp={sp} />
      </TableCard>
    </>
  );
}
