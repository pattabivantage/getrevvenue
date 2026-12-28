import { FileText, Plus, Sparkles } from "lucide-react";
import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader, StatusBadge, EmptyState } from "@/components/app/ui-bits";
import { DataTable, TableCard } from "@/components/app/data-table";
import { ListToolbar } from "@/components/app/list-controls";
import { Pagination, pageRange, searchTerm, str } from "@/components/app/pagination";
import { LinkButton } from "@/components/app/link-button";
import { dateOnly, money } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata = { title: "Quotations" };
type Row = { id: string; quote_number: string; status: string; total: number; event_date: string | null; valid_until: string | null; ai_generated: boolean; created_at: string; customer: { full_name: string } | null };

export default async function QuotationsPage({ searchParams }: PageProps<"/quotations">) {
  const ctx = await requireTenant();
  const sp = await searchParams;
  const loc = localeOf(ctx.tenant);
  const { page, from, to } = pageRange(sp);
  const q = searchTerm(str(sp.q));
  const status = str(sp.status);
  let query = ctx.supabase.from("quotations").select("id, quote_number, status, total, event_date, valid_until, ai_generated, created_at, customer:customers!inner(full_name)", { count: "exact" })
    .eq("tenant_id", ctx.tenant.id).order("created_at", { ascending: false }).range(from, to);
  if (ctx.branchId) query = query.eq("branch_id", ctx.branchId);
  if (status) query = query.eq("status", status);
  if (q) query = /\d/.test(q) ? query.ilike("quote_number", `%${q}%`) : query.ilike("customers.full_name", `%${q}%`);
  const { data, count, error } = await query;
  if (error) throw new Error(error.message);
  return (
    <>
      <PageHeader title="Quotations" description="Priced proposals for customers. Accepted quotations convert into bookings."
        actions={can(ctx.role, "sales") ? <LinkButton href="/quotations/new"><Plus /> New quotation</LinkButton> : undefined} />
      <TableCard>
        <ListToolbar placeholder="Search quote no. or customer" filters={[{ param: "status", label: "Status", options: ["draft", "sent", "accepted", "rejected", "expired"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })) }]} />
        <DataTable<Row> rows={(data ?? []) as unknown as Row[]} href={(r) => `/quotations/${r.id}`} empty={<EmptyState icon={FileText} title="No quotations" />}
          columns={[
            { header: "Quote", cell: (r) => <span className="flex items-center gap-1.5">{r.quote_number}{r.ai_generated && <Sparkles className="size-3.5 text-primary" aria-label="AI-assisted" />}</span> },
            { header: "Customer", cell: (r) => r.customer?.full_name },
            { header: "Event date", cell: (r) => dateOnly(r.event_date, loc) },
            { header: "Valid until", cell: (r) => dateOnly(r.valid_until, loc) },
            { header: "Total", align: "right", cell: (r) => money(r.total, loc) },
            { header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
          ]} />
        <Pagination page={page} total={count ?? 0} basePath="/quotations" sp={sp} />
      </TableCard>
    </>
  );
}
