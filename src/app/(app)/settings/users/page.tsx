import { requireCapability } from "@/lib/context";
import { formatPhone, userContact } from "@/lib/phone";
import { PageHeader, StatusBadge } from "@/components/app/ui-bits";
import { DataTable, TableCard } from "@/components/app/data-table";
import { ROLE_LABELS, type Role } from "@/lib/permissions";
import { AddMember, MemberRow } from "./members";
import { dateOnly } from "@/lib/format";
import { ResetRequests } from "@/components/app/reset-requests";

export const metadata = { title: "Users & roles" };
type Row = { id: string; role_key: Role; branch_id: string | null; status: string; created_at: string; user: { id: string; full_name: string | null; email: string; phone: string | null } };

export default async function UsersPage() {
  const ctx = await requireCapability("admin");
  const [{ data, error }, { data: roles }, { data: resets }] = await Promise.all([
    ctx.supabase.from("tenant_memberships").select("id, role_key, branch_id, status, created_at, user:users(id, full_name, email, phone)").eq("tenant_id", ctx.tenant.id).order("created_at"),
    ctx.supabase.from("roles").select("key, name, description").eq("scope", "tenant").order("rank"),
    // RLS shows only requests from people this user may reset.
    ctx.supabase.from("password_reset_requests").select("id, user_id, phone, created_at").eq("status", "open").order("created_at"),
  ]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];
  const requests = (resets ?? []).flatMap((q) => {
    const m = rows.find((r) => r.user.id === q.user_id);
    return m ? [{ ...q, phone: formatPhone(q.phone), name: m.user.full_name ?? userContact(m.user) }] : [];
  });
  return (
    <>
      <PageHeader title="Users & roles" description="Who can access this business and what they can do." actions={<AddMember branches={ctx.branches} isOwner={ctx.role === "business_owner"} />} />
      <ResetRequests requests={requests} />
      <TableCard>
        <DataTable<Row> rows={rows} columns={[
          { header: "Name", cell: (r) => <div><div className="font-medium">{r.user.full_name ?? "—"}{r.user.id === ctx.user.id && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}</div><div className="text-xs text-muted-foreground">{userContact(r.user)}</div></div> },
          { header: "Role", cell: (r) => ROLE_LABELS[r.role_key] },
          { header: "Branch scope", cell: (r) => ctx.branches.find((b) => b.id === r.branch_id)?.name ?? "All branches" },
          { header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
          { header: "Added", cell: (r) => dateOnly(r.created_at, ctx.tenant) },
          { header: "", cell: (r) => r.user.id === ctx.user.id ? null : <MemberRow member={{ id: r.id, user_id: r.user.id, role_key: r.role_key, branch_id: r.branch_id, status: r.status as "active", name: r.user.full_name ?? userContact(r.user) }} branches={ctx.branches} isOwner={ctx.role === "business_owner"} /> },
        ]} />
      </TableCard>
      <h2 className="mb-3 mt-8 text-sm font-semibold">Role permissions</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(roles ?? []).map((r) => <div key={r.key} className="rounded-lg border bg-card p-3"><div className="text-sm font-medium">{r.name}</div><div className="mt-1 text-xs text-muted-foreground">{r.description}</div></div>)}
      </div>
    </>
  );
}
