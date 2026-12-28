import Link from "next/link";
import { Wallet } from "lucide-react";
import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader, EmptyState } from "@/components/app/ui-bits";
import { DataTable, TableCard } from "@/components/app/data-table";
import { ListToolbar } from "@/components/app/list-controls";
import { Pagination, pageRange, searchTerm, str } from "@/components/app/pagination";
import { dateTime, money, titleCase } from "@/lib/format";

export const metadata = { title: "Payments" };
type Row = { id: string; amount: number; method: string; reference: string | null; paid_at: string; customer: { full_name: string } | null; invoice: { id: string; invoice_number: string } | null };

export default async function PaymentsPage({ searchParams }: PageProps<"/payments">) {
  const ctx = await requireTenant();
  const sp = await searchParams;
  const loc = localeOf(ctx.tenant);
  const { page, from, to } = pageRange(sp);
  const q = searchTerm(str(sp.q));
  const method = str(sp.method);
  let query = ctx.supabase.from("payments")
    .select("id, amount, method, reference, paid_at, customer:customers!inner(full_name), invoice:invoices!inner(id, invoice_number, branch_id)", { count: "exact" })
    .eq("tenant_id", ctx.tenant.id).order("paid_at", { ascending: false }).range(from, to);
  if (method) query = query.eq("method", method);
  if (ctx.branchId) query = query.eq("invoices.branch_id", ctx.branchId);
  if (q) query = query.ilike("customers.full_name", `%${q}%`);
  const { data, count, error } = await query;
  if (error) throw new Error(error.message);
  return (
    <>
      <PageHeader title="Payments" description="Every payment recorded against an invoice." />
      <TableCard>
        <ListToolbar placeholder="Search customer" filters={[{ param: "method", label: "Method", options: ["cash", "upi", "card", "bank_transfer", "cheque", "other"].map((m) => ({ value: m, label: titleCase(m) })) }]} />
        <DataTable<Row> rows={(data ?? []) as unknown as Row[]} empty={<EmptyState icon={Wallet} title="No payments" />}
          columns={[
            { header: "Date", cell: (r) => dateTime(r.paid_at, loc) },
            { header: "Customer", cell: (r) => <span className="font-medium">{r.customer?.full_name}</span> },
            { header: "Invoice", cell: (r) => r.invoice ? <Link href={`/invoices/${r.invoice.id}`} className="text-primary hover:underline">{r.invoice.invoice_number}</Link> : "—" },
            { header: "Method", cell: (r) => titleCase(r.method) },
            { header: "Reference", cell: (r) => <span className="text-muted-foreground">{r.reference ?? "—"}</span> },
            { header: "Amount", align: "right", cell: (r) => <span className="font-medium">{money(r.amount, loc)}</span> },
          ]} />
        <Pagination page={page} total={count ?? 0} basePath="/payments" sp={sp} />
      </TableCard>
    </>
  );
}
