"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarSearch, CheckCircle2, Clock, Combine, Loader2, UserCheck, Users, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState, Field, NativeSelect, Section } from "@/components/app/ui-bits";
import { checkAvailabilityAt, confirmBooking, type AvailabilityRow } from "@/lib/actions/sales";
import { findCustomerByMobile, saveCustomer } from "@/lib/actions/crm";
import { dateOnly, hoursLabel, minToTime, money, timeRange, type Locale } from "@/lib/format";
import { EVENT_TYPES } from "@/lib/locale-options";
import { previewTax } from "@/lib/tax";
import { cn } from "@/lib/utils";

type Slot = { id: string; name: string; start_min: number; end_min: number; price_basis: string };
const CUSTOM = "custom";
const TIMES = Array.from({ length: 49 }, (_, i) => i * 30); // 00:00 … 24:00 in 30-minute steps
const BASIS_LABEL: Record<string, string> = { half_day: "half-day price", full_day: "full-day price", hours: "priced by hours" };

export function BookingBuilder({ loc, today, branches, defaultBranch, slots, bufferMinutes, tax, initial }: {
  loc: Locale; today: string; branches: { id: string; name: string }[]; defaultBranch: string | null;
  slots: Slot[]; bufferMinutes: number;
  tax: { components: { name: string; rate: number }[]; inclusive: boolean; label: string };
  initial: { date: string; hall: string };
}) {
  const router = useRouter();
  const [date, setDate] = useState(initial.date || today);
  const [branch, setBranch] = useState(defaultBranch ?? "");
  const [mode, setMode] = useState<string>(slots[0]?.id ?? CUSTOM);
  const [start, setStart] = useState(10 * 60);
  const [end, setEnd] = useState(14 * 60);
  const [rows, setRows] = useState<AvailabilityRow[] | null>(null);
  const [checked, setChecked] = useState<{ date: string; start: number; end: number; label: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [picked, setPicked] = useState<string[]>(initial.hall ? [initial.hall] : []);

  const [c, setC] = useState({ mobile: "", full_name: "", address: "", email: "" });
  const [existing, setExisting] = useState<{ id: string; full_name: string } | null>(null);
  const [ev, setEv] = useState({ event_type: "Wedding", guest_count: "", notes: "", discount: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  const slot = slots.find((s) => s.id === mode);
  const range = slot ? { start: slot.start_min, end: slot.end_min, basis: slot.price_basis } : { start, end, basis: "hours" };
  const label = slot ? slot.name : hoursLabel(Math.max(0, end - start));
  const stale = () => setRows(null);

  async function check() {
    if (!date || date < today) return toast.error("Pick today or a later date");
    if (range.start >= range.end) return toast.error("The end time must be after the start time");
    setChecking(true);
    const res = await checkAvailabilityAt({ date, start_min: range.start, end_min: range.end, basis: range.basis, branch_id: branch || null });
    setChecking(false);
    if (!res.ok) return toast.error(res.error);
    const data = res.data!;
    setRows(data);
    setChecked({ date, start: range.start, end: range.end, label });
    setPicked((p) => p.filter((id) => data.some((r) => r.hall_id === id && r.available)));
  }

  const selected = (rows ?? []).filter((r) => picked.includes(r.hall_id));
  const branchesPicked = new Set(selected.map((r) => r.branch_id));
  const subtotal = selected.reduce((s, r) => s + Number(r.price), 0);
  const discount = Math.min(subtotal, Math.max(0, Number(ev.discount || 0)));
  const t = previewTax(subtotal - discount, tax.components, tax.inclusive);

  async function lookup() {
    if (c.mobile.replace(/\D/g, "").length < 7) return;
    setExisting(await findCustomerByMobile(c.mobile));
  }

  function confirm() {
    setErrors({});
    if (!rows || !checked) return toast.error("Check availability first");
    if (!selected.length) return toast.error("Select at least one hall");
    if (branchesPicked.size > 1) return toast.error("Halls in one booking must be in the same branch");
    startTransition(async () => {
      let customerId = existing?.id;
      if (!customerId) {
        const cr = await saveCustomer(c);
        if (!cr.ok) { setErrors(cr.fieldErrors ?? {}); toast.error(cr.error); return; }
        customerId = cr.data!.id;
        setExisting({ id: customerId, full_name: cr.data!.full_name });
      }
      const when = slot ? { slot_id: slot.id } : { start_min: checked.start, end_min: checked.end };
      const res = await confirmBooking({
        customer_id: customerId, hall_ids: selected.map((r) => r.hall_id), event_date: checked.date, ...when,
        event_type: ev.event_type, guest_count: ev.guest_count ? Number(ev.guest_count) : null,
        notes: ev.notes || null, discount: discount || undefined,
      });
      if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); if (/not available|just booked/.test(res.error)) check(); return; }
      toast.success("Booking confirmed and invoice issued");
      router.push(`/bookings/${res.data!.booking_id}`);
    });
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
      <div className="grid gap-6">
        <Section title="1. When">
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); check(); }}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Event date" required><Input type="date" value={date} min={today} onChange={(e) => { setDate(e.target.value); stale(); }} required /></Field>
              <Field label="Branch">
                <NativeSelect value={branch} onChange={(e) => { setBranch(e.target.value); stale(); }}>
                  <option value="">All branches</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </NativeSelect>
              </Field>
            </div>
            <div>
              <div className="mb-2 text-sm font-medium">Time</div>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Time">
                {[...slots.map((s) => ({ id: s.id, title: s.name, sub: `${timeRange(s.start_min, s.end_min)} · ${BASIS_LABEL[s.price_basis]}` })),
                  { id: CUSTOM, title: "Custom hours", sub: "Any start and end time" }].map((o) => (
                  <button key={o.id} type="button" role="radio" aria-checked={mode === o.id} onClick={() => { setMode(o.id); stale(); }}
                    className={cn("rounded-lg border px-3 py-2 text-left text-sm transition-colors", mode === o.id ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted")}>
                    <div className="font-medium">{o.title}</div><div className="text-xs text-muted-foreground">{o.sub}</div>
                  </button>
                ))}
              </div>
              {mode === CUSTOM && (
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <Field label="Starts"><NativeSelect className="w-28" value={start} onChange={(e) => { const v = Number(e.target.value); setStart(v); if (end <= v) setEnd(Math.min(1440, v + 4 * 60)); stale(); }}>
                    {TIMES.slice(0, -1).map((m) => <option key={m} value={m}>{minToTime(m)}</option>)}</NativeSelect></Field>
                  <Field label="Ends"><NativeSelect className="w-28" value={end} onChange={(e) => { setEnd(Number(e.target.value)); stale(); }}>
                    {TIMES.filter((m) => m > start).map((m) => <option key={m} value={m}>{minToTime(m)}</option>)}</NativeSelect></Field>
                  <div className="pb-2 text-sm text-muted-foreground"><Clock className="mr-1 inline size-3.5" />{hoursLabel(end - start)}</div>
                  <div className="flex gap-1 pb-1">
                    {[2, 4, 6, 8].map((h) => (
                      <Button key={h} type="button" variant="outline" size="xs" disabled={start + h * 60 > 1440}
                        onClick={() => { setEnd(start + h * 60); stale(); }}>{h}h</Button>
                    ))}
                  </div>
                </div>
              )}
              {bufferMinutes > 0 && <p className="mt-2 text-xs text-muted-foreground">Each hall is kept free for {bufferMinutes} minutes after every booking for cleaning and setup.</p>}
            </div>
            <div><Button type="submit" disabled={checking}>{checking ? <Loader2 className="animate-spin" /> : <CalendarSearch />} Show available halls</Button></div>
          </form>
        </Section>

        <Section title="2. Halls" description={checked ? `${dateOnly(checked.date, loc, "long")} · ${checked.label} · ${timeRange(checked.start, checked.end)}` : undefined}>
          {!rows ? (
            <EmptyState icon={CalendarSearch} title="Pick a date and time" description="Then show available halls to see what is free and what it costs for that time." />
          ) : rows.length === 0 ? (
            <EmptyState icon={XCircle} title="No halls set up" description="Add venues and halls under Setup first." />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {rows.map((r) => {
                const on = picked.includes(r.hall_id);
                return (
                  <label key={r.hall_id} className={cn("flex cursor-pointer gap-3 rounded-xl border p-3.5 transition-colors", on && "border-primary bg-primary/5 ring-1 ring-primary", !r.available && "cursor-not-allowed bg-muted/30 opacity-75")}>
                    <Checkbox className="mt-1" checked={on} disabled={!r.available}
                      onCheckedChange={(v) => setPicked(v ? [...picked, r.hall_id] : picked.filter((x) => x !== r.hall_id))} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-medium">{r.hall_name}</div>
                          <div className="text-xs text-muted-foreground">{r.venue_name} · {r.branch_name}</div>
                        </div>
                        {r.available
                          ? <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"><CheckCircle2 className="size-3.5" />Free</span>
                          : <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700"><XCircle className="size-3.5" />Taken</span>}
                      </div>
                      {r.is_combined && <div className="mt-1 inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary"><Combine className="size-3" />{r.includes}</div>}
                      <div className="mt-2 flex items-end justify-between gap-2">
                        <span className="flex items-center gap-1 text-xs text-muted-foreground"><Users className="size-3.5" />{r.capacity_seated} seated · {r.capacity_floating} floating</span>
                        <span className="font-semibold tabular">{money(r.price, loc)}</span>
                      </div>
                      {!r.available && <div className="mt-1 text-xs text-rose-700">{r.conflict}</div>}
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </Section>

        <Section title="3. Customer & event">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Mobile number" error={errors.mobile} required>
              <Input value={c.mobile} onChange={(e) => { setC({ ...c, mobile: e.target.value }); setExisting(null); }} onBlur={lookup} placeholder="+91 98400 12345" inputMode="tel" />
            </Field>
            {existing ? (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-sm text-emerald-800 sm:mt-6">
                <UserCheck className="size-4" /> Existing customer: <span className="font-medium">{existing.full_name}</span>
                <button type="button" className="ml-auto text-xs underline" onClick={() => setExisting(null)}>Not them</button>
              </div>
            ) : (
              <Field label="Full name" error={errors.full_name} required><Input value={c.full_name} onChange={(e) => setC({ ...c, full_name: e.target.value })} /></Field>
            )}
            {!existing && <>
              <Field label="Address" error={errors.address} className="sm:col-span-2" required><Input value={c.address} onChange={(e) => setC({ ...c, address: e.target.value })} placeholder="Door no., street, area, city" /></Field>
              <Field label="Email" error={errors.email}><Input type="email" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} /></Field>
            </>}
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Field label="Event type"><NativeSelect value={ev.event_type} onChange={(e) => setEv({ ...ev, event_type: e.target.value })}>{EVENT_TYPES.map((x) => <option key={x}>{x}</option>)}</NativeSelect></Field>
            <Field label="Guests" error={errors.guest_count}><Input type="number" min={1} value={ev.guest_count} onChange={(e) => setEv({ ...ev, guest_count: e.target.value })} /></Field>
            <Field label={`Discount (${loc.currency})`} error={errors.discount}><Input type="number" min={0} value={ev.discount} onChange={(e) => setEv({ ...ev, discount: e.target.value })} /></Field>
            <Field label="Notes" className="sm:col-span-3"><Textarea rows={2} value={ev.notes} onChange={(e) => setEv({ ...ev, notes: e.target.value })} /></Field>
          </div>
        </Section>
      </div>

      <aside className="xl:sticky xl:top-20 xl:self-start">
        <Section title="Summary">
          {checked && <div className="mb-3 text-sm"><div className="font-medium">{dateOnly(checked.date, loc, "long")}</div><div className="text-muted-foreground">{checked.label} · {timeRange(checked.start, checked.end)}</div></div>}
          {selected.length === 0 ? <p className="text-sm text-muted-foreground">No halls selected yet.</p> : (
            <div className="space-y-1.5 text-sm">
              {selected.map((r) => <div key={r.hall_id} className="flex justify-between gap-2"><span className="truncate">{r.hall_name}</span><span className="tabular">{money(r.price, loc)}</span></div>)}
              {discount > 0 && <div className="flex justify-between text-muted-foreground"><span>Discount</span><span className="tabular">−{money(discount, loc)}</span></div>}
              {t.lines.map((l) => <div key={l.name} className="flex justify-between text-muted-foreground"><span>{l.name} {l.rate}%{tax.inclusive ? " (incl.)" : ""}</span><span className="tabular">{money(l.amount, loc)}</span></div>)}
              <div className="flex justify-between border-t pt-2 text-base font-semibold"><span>Total</span><span className="tabular">{money(t.total, loc)}</span></div>
            </div>
          )}
          {branchesPicked.size > 1 && <p className="mt-2 text-xs text-rose-700">Halls in one booking must be in the same branch.</p>}
          <Button className="mt-4 w-full" size="lg" onClick={confirm} disabled={pending || !selected.length || branchesPicked.size > 1}>
            {pending && <Loader2 className="animate-spin" />} Confirm booking & invoice
          </Button>
          <p className="mt-2 text-xs text-muted-foreground">Reserves the halls for this time and issues the {tax.components.length ? `${tax.label} ` : ""}invoice in one step. Prices are rechecked when you confirm.</p>
        </Section>
      </aside>
    </div>
  );
}
