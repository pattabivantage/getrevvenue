import { requireTenant, localeOf } from "@/lib/context";
import { PageHeader } from "@/components/app/ui-bits";
import { todayIn } from "@/lib/format";
import { can } from "@/lib/permissions";
import { AvailabilityChecker } from "./checker";
import { checkAvailability } from "@/lib/actions/sales";

export const metadata = { title: "Check availability" };

export default async function AvailabilityPage({ searchParams }: PageProps<"/availability">) {
  const ctx = await requireTenant();
  const sp = await searchParams;
  const date = typeof sp.date === "string" ? sp.date : "";
  const slot = typeof sp.slot === "string" ? sp.slot : "full_day";
  const pre = date && date >= todayIn(ctx.tenant.timezone) ? await checkAvailability({ date, slot, branch_id: ctx.branchId }) : null;
  return (
    <>
      <PageHeader eyebrow="Step 1 of the booking workflow" title="Check hall availability"
        description="Pick a date and slot to see which halls are free. From an available hall you can register the customer and create an enquiry." />
      <AvailabilityChecker
        loc={localeOf(ctx.tenant)} today={todayIn(ctx.tenant.timezone)} branches={ctx.branches}
        defaultBranch={ctx.branchId} canCreate={can(ctx.role, "sales")}
        initial={{ date, slot, rows: pre?.ok ? pre.data! : null }}
      />
    </>
  );
}
