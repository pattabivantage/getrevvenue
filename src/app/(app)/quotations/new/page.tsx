import Link from "next/link";
import { requireCapability, localeOf } from "@/lib/context";
import { PageHeader } from "@/components/app/ui-bits";
import { QuotationBuilder } from "./builder";
import { todayIn } from "@/lib/format";

export const metadata = { title: "New quotation" };

export default async function NewQuotationPage({ searchParams }: PageProps<"/quotations/new">) {
  const ctx = await requireCapability("sales");
  const sp = await searchParams;
  const enquiryId = typeof sp.enquiry === "string" ? sp.enquiry : null;
  const [{ data: customers }, { data: halls }, enquiry] = await Promise.all([
    ctx.supabase.from("customers").select("id, full_name, mobile").eq("tenant_id", ctx.tenant.id).order("full_name").limit(1000),
    ctx.supabase.from("halls").select("id, name, branch_id, price_full_day, price_half_day, capacity_seated").eq("tenant_id", ctx.tenant.id).eq("is_active", true).order("name"),
    enquiryId
      ? ctx.supabase.from("enquiries").select("id, customer_id, lead_id, branch_id, hall_id, event_date, slot, guest_count, budget, message").eq("id", enquiryId).eq("tenant_id", ctx.tenant.id).maybeSingle().then((r) => r.data)
      : Promise.resolve(null),
  ]);
  return (
    <>
      <PageHeader eyebrow={<Link href="/quotations" className="hover:underline">Quotations</Link>} title="Quotation builder"
        description="Add halls and services. Taxes are calculated from your business settings." />
      <QuotationBuilder loc={localeOf(ctx.tenant)} customers={customers ?? []} branches={ctx.branches} halls={halls ?? []} enquiry={enquiry}
        tax={{ components: ctx.tenant.tax_components, inclusive: ctx.tenant.prices_include_tax, label: ctx.tenant.tax_label }} defaultBranch={ctx.branchId}
        defaultValidUntil={new Date(Date.parse(todayIn(ctx.tenant.timezone)) + 14 * 864e5).toISOString().slice(0, 10)} />
    </>
  );
}
