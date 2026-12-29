"use client";
import { Clock } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect } from "@/components/app/ui-bits";
import { hoursLabel, minToTime, type Locale } from "@/lib/format";
import { cn } from "@/lib/utils";

/** 00:00 … 24:00 in 15-minute steps. */
const QUARTERS = Array.from({ length: 97 }, (_, i) => i * 15);

/** "Hall needed from / to": the hours that are reserved for this booking. */
export function TimeRangeFields({ start, end, onChange, className }: {
  start: number; end: number; onChange: (start: number, end: number) => void; className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-end gap-3", className)}>
      <Field label="Hall needed from" required>
        <NativeSelect className="w-28" value={start} onChange={(e) => { const v = Number(e.target.value); onChange(v, end > v ? end : Math.min(1440, v + 4 * 60)); }}>
          {QUARTERS.slice(0, -1).map((m) => <option key={m} value={m}>{minToTime(m)}</option>)}
        </NativeSelect>
      </Field>
      <Field label="To" required>
        <NativeSelect className="w-28" value={end} onChange={(e) => onChange(start, Number(e.target.value))}>
          {QUARTERS.filter((m) => m > start).map((m) => <option key={m} value={m}>{minToTime(m)}</option>)}
        </NativeSelect>
      </Field>
      <div className="pb-2 text-sm text-muted-foreground"><Clock className="mr-1 inline size-3.5" />{hoursLabel(Math.max(0, end - start))}</div>
    </div>
  );
}

export type BookingExtras = {
  guest_count: string; food_service: "" | "buffet" | "dine"; referred_by: string;
  ac_charge: string; eb_charge: string; discount: string;
};
export const EMPTY_EXTRAS: BookingExtras = { guest_count: "", food_service: "", referred_by: "", ac_charge: "", eb_charge: "", discount: "" };

const num = (v: string) => Math.max(0, Number(v || 0));
/** AC + EB charges entered, as numbers. */
export const extraCharges = (x: BookingExtras) => ({ ac: num(x.ac_charge), eb: num(x.eb_charge) });

/** What confirmBooking expects from these fields. */
export function extrasPayload(x: BookingExtras, opts?: { withDiscount?: boolean }) {
  return {
    guest_count: x.guest_count ? Number(x.guest_count) : null,
    food_service: x.food_service || null,
    referred_by: x.referred_by.trim() || null,
    ac_charge: num(x.ac_charge),
    eb_charge: num(x.eb_charge),
    ...(opts?.withDiscount === false ? {} : { discount: num(x.discount) }),
  };
}

/** Pax, food service, referral, AC and EB charges and discount, as entered when making a booking. */
export function BookingExtrasFields({ value: x, onChange, loc, errors = {}, showDiscount = true, className }: {
  value: BookingExtras; onChange: (v: BookingExtras) => void; loc: Locale;
  errors?: Record<string, string>; showDiscount?: boolean; className?: string;
}) {
  const set = (k: keyof BookingExtras) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange({ ...x, [k]: e.target.value });
  const cur = loc.currency;
  return (
    <div className={cn("grid gap-4 sm:grid-cols-2", className)}>
      <Field label="Number of pax" error={errors.guest_count} required>
        <Input type="number" min={1} inputMode="numeric" value={x.guest_count} onChange={set("guest_count")} placeholder="e.g. 500" />
      </Field>
      <Field label="Food service" error={errors.food_service}>
        <div className="flex gap-1.5" role="radiogroup" aria-label="Food service">
          {([["buffet", "Buffet"], ["dine", "Dine (served)"], ["", "Not needed"]] as const).map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={x.food_service === v} onClick={() => onChange({ ...x, food_service: v })}
              className={cn("h-9 flex-1 rounded-md border px-2 text-sm transition-colors", x.food_service === v ? "border-primary bg-primary/5 font-medium text-primary ring-1 ring-primary" : "hover:bg-muted")}>
              {l}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Referred by" error={errors.referred_by} hint="Name or mobile of the person or agent who referred them" className="sm:col-span-2">
        <Input value={x.referred_by} onChange={set("referred_by")} maxLength={200} />
      </Field>
      <Field label={`AC charges (${cur})`} error={errors.ac_charge}>
        <Input type="number" min={0} step="0.01" value={x.ac_charge} onChange={set("ac_charge")} placeholder="0" />
      </Field>
      <Field label={`EB charges (${cur})`} error={errors.eb_charge} hint="Electricity">
        <Input type="number" min={0} step="0.01" value={x.eb_charge} onChange={set("eb_charge")} placeholder="0" />
      </Field>
      {showDiscount && (
        <Field label={`Discount (${cur})`} error={errors.discount}>
          <Input type="number" min={0} step="0.01" value={x.discount} onChange={set("discount")} placeholder="0" />
        </Field>
      )}
    </div>
  );
}
