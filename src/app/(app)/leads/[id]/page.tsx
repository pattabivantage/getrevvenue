import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader, Section, StatusBadge, DescList } from "@/components/app/ui-bits";
import { dateOnly, dateTime, money, titleCase, SLOT_LABEL } from "@/lib/format";
import { can } from "@/lib/permissions";
import { ActivityComposer, LeadAI, StageSelect } from "./lead-client";

export default async function LeadPage({ params }: PageProps<"/leads/[id]">) {
  const { id } = await params;
  const ctx = await requireTenant();
  const loc = localeOf(ctx.tenant);
  const sb = ctx.supabase;
  const { data: l } = await sb.from("leads")
    .select("*, customer:customers(id, full_name, mobile, email), branch:branches(name), assignee:users!leads_assigned_to_fkey(full_name)")
    .eq("id", id).eq("tenant_id", ctx.tenant.id).maybeSingle();
  if (!l) notFound();
  const [{ data: acts }, { data: enqs }] = await Promise.all([
    sb.from("lead_activities").select("id, type, content, created_at, author:users!lead_activities_created_by_fkey(full_name)").eq("lead_id", id).order("created_at", { ascending: false }),
    sb.from("enquiries").select("id, event_date, slot, status, hall:halls(name)").eq("lead_id", id),
  ]);
  const canEdit = can(ctx.role, "sales");
  return (
    <>
      <PageHeader eyebrow={<Link href="/leads" className="hover:underline">Lead pipeline</Link>} title={l.title}
        description={<span className="flex items-center gap-2"><StatusBadge status={l.status} /><StatusBadge status={l.priority} /> {l.customer.full_name}</span>}
        actions={canEdit ? <StageSelect id={l.id} status={l.status} /> : undefined} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section title="Details">
            <DescList items={[
              ["Customer", <Link key="c" href={`/customers/${l.customer.id}`} className="text-primary hover:underline">{l.customer.full_name}</Link>],
              ["Mobile", l.customer.mobile], ["Event", l.event_type], ["Event date", dateOnly(l.event_date, loc)],
              ["Guests", l.guest_count], ["Estimated value", l.estimated_value ? money(l.estimated_value, loc) : "—"],
              ["Source", titleCase(l.source)], ["Branch", l.branch?.name ?? "Any"], ["Owner", l.assignee?.full_name],
              ["Next follow-up", dateOnly(l.next_follow_up, loc)],
            ]} />
            {l.lost_reason && <p className="mt-4 text-sm text-rose-700">Lost: {l.lost_reason}</p>}
          </Section>
          <Section title="Activity">
            {canEdit && <ActivityComposer leadId={l.id} />}
            <ol className="mt-4 space-y-4 border-l pl-5">
              {(acts ?? []).map((a) => (
                <li key={a.id} className="relative">
                  <span className="absolute -left-[25px] top-1.5 size-2.5 rounded-full border-2 border-card bg-primary" />
                  <div className="text-xs text-muted-foreground">{titleCase(a.type)} · {(a.author as unknown as { full_name: string } | null)?.full_name ?? "System"} · {dateTime(a.created_at, loc)}</div>
                  <div className="mt-0.5 whitespace-pre-wrap text-sm">{a.content}</div>
                </li>
              ))}
              {!acts?.length && <li className="text-sm text-muted-foreground">No activity yet.</li>}
            </ol>
          </Section>
        </div>
        <div className="space-y-6">
          <LeadAI leadId={l.id} canEdit={canEdit} summary={l.ai_summary} score={l.ai_score} />
          <Section title="Enquiries">
            {!enqs?.length ? <p className="text-sm text-muted-foreground">No enquiries linked.</p> : (
              <ul className="space-y-2 text-sm">{enqs.map((e) => (
                <li key={e.id} className="flex items-center justify-between"><Link href={`/enquiries/${e.id}`} className="hover:text-primary">{(e.hall as unknown as { name: string })?.name} · {dateOnly(e.event_date, loc, "short")} · {SLOT_LABEL[e.slot]}</Link><StatusBadge status={e.status} /></li>
              ))}</ul>
            )}
          </Section>
        </div>
      </div>
    </>
  );
}
