import { Inbox, Plus } from "lucide-react";
import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader, StatusBadge, EmptyState } from "@/components/app/ui-bits";
import { DataTable, TableCard } from "@/components/app/data-table";
import { ListToolbar } from "@/components/app/list-controls";
import { Pagination, pageRange, searchTerm, str } from "@/components/app/pagination";
import { LinkButton } from "@/components/app/link-button";
import { dateOnly, money, SLOT_LABEL } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata = { title: "Enquiries" };

type Row = { id: string; event_date: string; slot: string; event_type: string; guest_count: number | null; budget: number | null; status: string; created_at: string;
  customer: { full_name: string; mobile: string } | null; hall: { name: string } | null; branch: { name: string } | null };

export default async function EnquiriesPage({ searchParams }: PageProps<"/enquiries">) {
  const ctx = await requireTenant();
  const sp = await searchParams;
  const loc = localeOf(ctx.tenant);
  const { page, from, to } = pageRange(sp);
  const q = searchTerm(str(sp.q));
  const status = str(sp.status);
  const when = str(sp.when);

  let query = ctx.supabase.from("enquiries")
    .select("id, event_date, slot, event_type, guest_count, budget, status, created_at, customer:customers!inner(full_name, mobile), hall:halls(name), branch:branches(name)", { count: "exact" })
    .eq("tenant_id", ctx.tenant.id).order("event_date", { ascending: when !== "past" }).range(from, to);
  if (ctx.branchId) query = query.eq("branch_id", ctx.branchId);
  if (status) query = query.eq("status", status);
  if (when === "upcoming") query = query.gte("event_date", new Date().toISOString().slice(0, 10));
  if (when === "past") query = query.lt("event_date", new Date().toISOString().slice(0, 10));
  if (q) query = query.or(`full_name.ilike.%${q}%,mobile.ilike.%${q}%`, { referencedTable: "customers" });
  const { data, count, error } = await query;
  if (error) throw new Error(error.message);

  return (
    <>
      <PageHeader title="Enquiries" description="Customer requests for a hall on a date. An enquiry does not reserve the hall until a booking is confirmed."
        actions={can(ctx.role, "sales") ? <LinkButton href="/availability"><Plus /> New enquiry</LinkButton> : undefined} />
      <TableCard>
        <ListToolbar placeholder="Search customer name or mobile" filters={[
          { param: "status", label: "Status", options: ["open", "quoted", "converted", "lost", "cancelled"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })) },
          { param: "when", label: "Date", options: [{ value: "upcoming", label: "Upcoming" }, { value: "past", label: "Past" }] },
        ]} />
        <DataTable<Row> rows={(data ?? []) as unknown as Row[]} href={(r) => `/enquiries/${r.id}`}
          empty={<EmptyState icon={Inbox} title="No enquiries" description="Start by checking availability for a date." action={<LinkButton href="/availability">Check availability</LinkButton>} />}
          columns={[
            { header: "Customer", cell: (r) => <div><div>{r.customer?.full_name}</div><div className="text-xs font-normal text-muted-foreground">{r.customer?.mobile}</div></div> },
            { header: "Event", cell: (r) => <div><div>{r.event_type}</div><div className="text-xs text-muted-foreground">{r.guest_count ? `${r.guest_count} guests` : "—"}</div></div> },
            { header: "Date", cell: (r) => <div><div>{dateOnly(r.event_date, loc)}</div><div className="text-xs text-muted-foreground">{SLOT_LABEL[r.slot]}</div></div> },
            { header: "Hall", cell: (r) => <div><div>{r.hall?.name}</div><div className="text-xs text-muted-foreground">{r.branch?.name}</div></div> },
            { header: "Budget", align: "right", cell: (r) => (r.budget ? money(r.budget, loc) : "—") },
            { header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
          ]} />
        <Pagination page={page} total={count ?? 0} basePath="/enquiries" sp={sp} />
      </TableCard>
    </>
  );
}
