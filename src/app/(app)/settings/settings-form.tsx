"use client";
import { useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Field, NativeSelect, Section } from "@/components/app/ui-bits";
import { useAction } from "@/hooks/use-action";
import { saveSettings } from "@/lib/actions/setup";
import { CURRENCIES, LOCALES, TAX_PRESETS, TIMEZONES } from "@/lib/locale-options";
import { money, dateOnly } from "@/lib/format";

type S = { name: string; currency: string; timezone: string; locale: string; tax_label: string; tax_registration_no: string; tax_components: { name: string; rate: number }[]; tax_enabled: boolean; prices_include_tax: boolean; invoice_prefix: string; quotation_prefix: string; booking_prefix: string; hold_minutes: number; booking_buffer_minutes: number; half_day_hours: number };

export function SettingsForm({ initial }: { initial: S }) {
  const [f, setF] = useState<S>(initial);
  const { run, pending, fieldErrors } = useAction(saveSettings);
  const totalRate = f.tax_components.reduce((s, c) => s + Number(c.rate || 0), 0);
  const tz = (TIMEZONES as readonly string[]).includes(f.timezone) ? TIMEZONES : [f.timezone, ...TIMEZONES];
  return (
    <form className="grid max-w-4xl gap-6" onSubmit={(e) => { e.preventDefault(); run(f); }}>
      <Section title="Business">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Business name" error={fieldErrors.name} required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        </div>
      </Section>
      <Section title="Localisation" description="Applies to every amount and date shown to your team and on documents.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Currency" error={fieldErrors.currency}><NativeSelect value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>{CURRENCIES.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</NativeSelect></Field>
          <Field label="Timezone" error={fieldErrors.timezone}><NativeSelect value={f.timezone} onChange={(e) => setF({ ...f, timezone: e.target.value })}>{tz.map((t) => <option key={t}>{t}</option>)}</NativeSelect></Field>
          <Field label="Number & date format"><NativeSelect value={f.locale} onChange={(e) => setF({ ...f, locale: e.target.value })}>{LOCALES.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</NativeSelect></Field>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Preview: {money(123456.5, f)} · {dateOnly("2026-12-25", f, "long")}</p>
        <p className="mt-1 text-xs text-muted-foreground">Changing the currency affects new documents; existing invoices keep the currency they were issued in.</p>
      </Section>
      <Section title="Tax" description="Supports GST (CGST/SGST/IGST), VAT or sales tax. Switch it off if the business is not registered for tax.">
        <label className="flex items-center gap-2 text-sm font-medium"><Switch checked={f.tax_enabled} onCheckedChange={(v) => setF({ ...f, tax_enabled: !!v })} /> Charge {f.tax_label || "tax"} on quotations and invoices</label>
        {!f.tax_enabled ? (
          <p className="mt-2 text-sm text-muted-foreground">New quotations and invoices will have no tax lines; prices are charged as entered. Your tax settings are kept for when you switch it back on. Existing documents are not changed.</p>
        ) : (<>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Field label="Apply preset"><NativeSelect value="" onChange={(e) => { const p = TAX_PRESETS.find((x) => x.id === e.target.value); if (p) setF({ ...f, tax_label: p.tax_label, tax_components: p.components, tax_enabled: p.components.length > 0 }); }}>
            <option value="">Choose…</option>{TAX_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </NativeSelect></Field>
          <Field label="Tax label" error={fieldErrors.tax_label}><Input value={f.tax_label} onChange={(e) => setF({ ...f, tax_label: e.target.value })} /></Field>
          <Field label="Registration no."><Input value={f.tax_registration_no} onChange={(e) => setF({ ...f, tax_registration_no: e.target.value })} /></Field>
        </div>
        <div className="mt-4 space-y-2">
          <div className="text-xs font-medium text-muted-foreground">Components (total {totalRate}%)</div>
          {f.tax_components.map((c, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input className="w-40" value={c.name} onChange={(e) => setF({ ...f, tax_components: f.tax_components.map((x, n) => n === i ? { ...x, name: e.target.value } : x) })} aria-label="Component name" />
              <Input className="w-28" type="number" min={0} max={100} step="0.01" value={c.rate} onChange={(e) => setF({ ...f, tax_components: f.tax_components.map((x, n) => n === i ? { ...x, rate: Number(e.target.value) } : x) })} aria-label="Rate %" />
              <span className="text-sm text-muted-foreground">%</span>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => setF({ ...f, tax_components: f.tax_components.filter((_, n) => n !== i) })} aria-label="Remove"><Trash2 /></Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => setF({ ...f, tax_components: [...f.tax_components, { name: "", rate: 0 }] })} disabled={f.tax_components.length >= 5}><Plus /> Add component</Button>
          {fieldErrors.tax_components && <p className="text-xs text-rose-600">Each component needs a name and a rate between 0 and 100.</p>}
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm"><Switch checked={f.prices_include_tax} onCheckedChange={(v) => setF({ ...f, prices_include_tax: !!v })} /> Hall and service prices already include tax</label>
        </>)}
      </Section>
      <Section title="Documents & holds">
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Invoice prefix" error={fieldErrors.invoice_prefix}><Input value={f.invoice_prefix} onChange={(e) => setF({ ...f, invoice_prefix: e.target.value.toUpperCase() })} /></Field>
          <Field label="Quotation prefix" error={fieldErrors.quotation_prefix}><Input value={f.quotation_prefix} onChange={(e) => setF({ ...f, quotation_prefix: e.target.value.toUpperCase() })} /></Field>
          <Field label="Booking prefix" error={fieldErrors.booking_prefix}><Input value={f.booking_prefix} onChange={(e) => setF({ ...f, booking_prefix: e.target.value.toUpperCase() })} /></Field>
          <Field label="Hold duration (min)" error={fieldErrors.hold_minutes}><Input type="number" min={5} max={10080} value={f.hold_minutes} onChange={(e) => setF({ ...f, hold_minutes: Number(e.target.value) })} /></Field>
        </div>
      </Section>
      <Section title="Booking times" description="How bookings for any hours are spaced and priced. Named time slots are managed below.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Buffer between bookings (min)" error={fieldErrors.booking_buffer_minutes} hint="Kept free after every booking of a hall for cleaning and setup. 0 = back-to-back allowed.">
            <Input type="number" min={0} max={720} step={15} value={f.booking_buffer_minutes} onChange={(e) => setF({ ...f, booking_buffer_minutes: Number(e.target.value) })} />
          </Field>
          <Field label="Half day = up to (hours)" error={fieldErrors.half_day_hours} hint="A custom-hours booking this long or shorter can be charged a hall's half-day price when that is cheaper than its hour bands.">
            <Input type="number" min={0.5} max={24} step={0.5} value={f.half_day_hours} onChange={(e) => setF({ ...f, half_day_hours: Number(e.target.value) })} />
          </Field>
        </div>
      </Section>
      <div><Button type="submit" size="lg" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Save settings</Button></div>
    </form>
  );
}
