import { Receipt } from "lucide-react";
import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader, StatusBadge, EmptyState, KpiCard } from "@/components/app/ui-bits";
import { DataTable, TableCard } from "@/components/app/data-table";
import { ListToolbar } from "@/components/app/list-controls";
import { Pagination, pageRange, searchTerm, str } from "@/components/app/pagination";
import { dateOnly, money, todayIn } from "@/lib/format";

export const metadata = { title: "Invoices" };
type Row = { id: string; invoice_number: string; issue_date: string; due_date: string | null; status: string; total: number; amount_paid: number; customer: { full_name: string } | null; booking: { booking_number: string; event_date: string } | null };

export default async function InvoicesPage({ searchParams }: PageProps<"/invoices">) {
  const ctx = await requireTenant();
  const sp = await searchParams;
  const loc = localeOf(ctx.tenant);
  const { page, from, to } = pageRange(sp);
  const q = searchTerm(str(sp.q));
  const status = str(sp.status);
  const today = todayIn(ctx.tenant.timezone);

  let query = ctx.supabase.from("invoices")
    .select("id, invoice_number, issue_date, due_date, status, total, amount_paid, customer:customers!inner(full_name), booking:bookings(booking_number, event_date)", { count: "exact" })
    .eq("tenant_id", ctx.tenant.id).order("issue_date", { ascending: false }).order("invoice_number", { ascending: false }).range(from, to);
  if (ctx.branchId) query = query.eq("branch_id", ctx.branchId);
  if (status === "outstanding") query = query.in("status", ["issued", "partially_paid"]);
  else if (status === "overdue") query = query.in("status", ["issued", "partially_paid"]).lt("due_date", today);
  else if (status) query = query.eq("status", status);
  if (q) query = /\d/.test(q) ? query.ilike("invoice_number", `%${q}%`) : query.ilike("customers.full_name", `%${q}%`);
  const { data, count, error } = await query;
  if (error) throw new Error(error.message);

  let totals = ctx.supabase.from("invoices").select("total, amount_paid, status, due_date").eq("tenant_id", ctx.tenant.id).neq("status", "void");
  if (ctx.branchId) totals = totals.eq("branch_id", ctx.branchId);
  const { data: all } = await totals;
  const outstanding = (all ?? []).reduce((s, i) => s + Number(i.total) - Number(i.amount_paid), 0);
  const overdue = (all ?? []).filter((i) => i.status !== "paid" && i.due_date && i.due_date < today).reduce((s, i) => s + Number(i.total) - Number(i.amount_paid), 0);
  const billed = (all ?? []).reduce((s, i) => s + Number(i.total), 0);

  return (
    <>
      <PageHeader title="Invoices" description={`Generated automatically when a booking is confirmed. ${ctx.tenant.tax_enabled ? `Tax: ${ctx.tenant.tax_label}.` : "Tax is switched off for this business."}`} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <KpiCard label="Total billed" value={money(billed, loc)} />
        <KpiCard label="Outstanding" value={money(outstanding, loc)} />
        <KpiCard label="Overdue" value={money(overdue, loc)} hint={overdue > 0 ? "Past due date" : "Nothing overdue"} />
      </div>
      <TableCard>
        <ListToolbar placeholder="Search invoice no. or customer" filters={[{ param: "status", label: "Status", options: [
          { value: "outstanding", label: "Outstanding" }, { value: "overdue", label: "Overdue" }, { value: "issued", label: "Issued" },
          { value: "partially_paid", label: "Partially paid" }, { value: "paid", label: "Paid" }, { value: "void", label: "Void" }] }]} />
        <DataTable<Row> rows={(data ?? []) as unknown as Row[]} href={(r) => `/invoices/${r.id}`}
          empty={<EmptyState icon={Receipt} title="No invoices" description="Confirm a booking to generate its invoice." />}
          columns={[
            { header: "Invoice", cell: (r) => r.invoice_number },
            { header: "Customer", cell: (r) => r.customer?.full_name },
            { header: "Issued", cell: (r) => dateOnly(r.issue_date, loc) },
            { header: "Due", cell: (r) => <span className={r.status !== "paid" && r.status !== "void" && r.due_date && r.due_date < today ? "font-medium text-rose-600" : ""}>{dateOnly(r.due_date, loc)}</span> },
            { header: "Event", cell: (r) => r.booking ? <span className="text-muted-foreground">{r.booking.booking_number} · {dateOnly(r.booking.event_date, loc)}</span> : "—" },
            { header: "Total", align: "right", cell: (r) => money(r.total, loc) },
            { header: "Balance", align: "right", cell: (r) => money(Number(r.total) - Number(r.amount_paid), loc) },
            { header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
          ]} />
        <Pagination page={page} total={count ?? 0} basePath="/invoices" sp={sp} />
      </TableCard>
    </>
  );
}
