import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader } from "@/components/app/ui-bits";
import { can } from "@/lib/permissions";
import { PipelineBoard, NewLeadDialog, PrioritizeButton } from "./board";
import { todayIn } from "@/lib/format";

export const metadata = { title: "Lead pipeline" };

export default async function LeadsPage() {
  const ctx = await requireTenant();
  let q = ctx.supabase.from("leads")
    .select("id, title, status, priority, source, event_type, event_date, guest_count, estimated_value, next_follow_up, ai_score, customer:customers(full_name), assignee:users!leads_assigned_to_fkey(full_name)")
    .eq("tenant_id", ctx.tenant.id).order("updated_at", { ascending: false }).limit(500);
  if (ctx.branchId) q = q.or(`branch_id.eq.${ctx.branchId},branch_id.is.null`);
  const [{ data: leads, error }, { data: customers }] = await Promise.all([
    q, ctx.supabase.from("customers").select("id, full_name, mobile").eq("tenant_id", ctx.tenant.id).order("full_name").limit(1000),
  ]);
  if (error) throw new Error(error.message);
  const canEdit = can(ctx.role, "sales");
  return (
    <>
      <PageHeader title="Lead pipeline" description="Track every opportunity from first contact to a won booking."
        actions={canEdit ? <><PrioritizeButton titles={Object.fromEntries((leads ?? []).map((l) => [l.id, l.title]))} /><NewLeadDialog customers={customers ?? []} branches={ctx.branches} currency={ctx.tenant.currency} /></> : undefined} />
      <PipelineBoard leads={(leads ?? []) as never} loc={localeOf(ctx.tenant)} canEdit={canEdit} today={todayIn(ctx.tenant.timezone)} />
    </>
  );
}
