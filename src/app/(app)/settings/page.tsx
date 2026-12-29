import { requireCapability } from "@/lib/context";
import { PageHeader } from "@/components/app/ui-bits";
import { SettingsForm } from "./settings-form";
import { TimeSlotsForm } from "./time-slots";

export const metadata = { title: "Business settings" };

export default async function SettingsPage() {
  const ctx = await requireCapability("admin");
  const t = ctx.tenant;
  const { data: slots } = await ctx.supabase.from("time_slots").select("id, name, start_min, end_min, price_basis, is_active, legacy_key")
    .eq("tenant_id", t.id).order("sort_order");
  return (
    <>
      <PageHeader title="Business settings" description="Localisation, tax and document numbering for this business." />
      <SettingsForm initial={{
        name: t.name, currency: t.currency, timezone: t.timezone, locale: t.locale, tax_label: t.tax_label,
        tax_registration_no: t.tax_registration_no ?? "", tax_components: t.tax_components, tax_enabled: t.tax_enabled, prices_include_tax: t.prices_include_tax,
        invoice_prefix: t.invoice_prefix, quotation_prefix: t.quotation_prefix, booking_prefix: t.booking_prefix, hold_minutes: t.hold_minutes,
        booking_buffer_minutes: t.booking_buffer_minutes, half_day_hours: Number(t.half_day_hours),
      }} />
      <TimeSlotsForm initial={slots ?? []} />
    </>
  );
}
