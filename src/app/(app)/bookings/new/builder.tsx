"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CalendarSearch, CheckCircle2, Combine, Loader2, UserCheck, Users, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, Field, NativeSelect, Section } from "@/components/app/ui-bits";
import { checkAvailabilityAt, confirmBooking, type AvailabilityRow } from "@/lib/actions/sales";
import { findCustomerByMobile, saveCustomer, setCustomerAltMobile } from "@/lib/actions/crm";
import { OrderPhotoPicker, type OrderFields, type OrderPhoto } from "@/components/app/order-photo";
import { dateOnly, hoursLabel, money, timeRange, type Locale } from "@/lib/format";
import { BookingExtrasFields, EMPTY_EXTRAS, TimeRangeFields, extraCharges, extrasPayload } from "@/components/app/booking-details";
import { EVENT_TYPES } from "@/lib/locale-options";
import { previewTax } from "@/lib/tax";
import { cn } from "@/lib/utils";

type Slot = { id: string; name: string; start_min: number; end_min: number; price_basis: string };
const CUSTOM = "custom";
/** "18:30" → 1110, rounded to the quarter hour (start down, end up). */
function toMin(t: string | null, round: "down" | "up"): number | null {
  const m = t ? /^(\d{1,2}):(\d{2})$/.exec(t.trim()) : null;
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  if (v < 0 || v > 1440) return null;
  return round === "down" ? Math.floor(v / 15) * 15 : Math.min(1440, Math.ceil(v / 15) * 15);
}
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
  // The hours the hall is needed. Picking a slot fills them in; they can then be adjusted.
  const [start, setStart] = useState(slots[0]?.start_min ?? 10 * 60);
  const [end, setEnd] = useState(slots[0]?.end_min ?? 14 * 60);
  const [rows, setRows] = useState<AvailabilityRow[] | null>(null);
  const [checked, setChecked] = useState<{ date: string; start: number; end: number; label: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [picked, setPicked] = useState<string[]>(initial.hall ? [initial.hall] : []);

  const [c, setC] = useState({ mobile: "", alt_mobile: "", full_name: "", address: "", email: "" });
  const [existing, setExisting] = useState<{ id: string; full_name: string; alt_mobile?: string | null } | null>(null);
  const [photo, setPhoto] = useState<OrderPhoto | null>(null);
  const [unclear, setUnclear] = useState<string[]>([]);
  // A paper order without a mobile number: ask for it straight away.
  const [askMobile, setAskMobile] = useState<{ open: boolean; value: string; name: string | null }>({ open: false, value: "", name: null });
  const [ev, setEv] = useState({ event_type: "Wedding", notes: "" });
  const [extras, setExtras] = useState(EMPTY_EXTRAS);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  const slot = slots.find((s) => s.id === mode);
  const range = { start, end, basis: slot ? slot.price_basis : "hours" };
  const label = slot ? slot.name : hoursLabel(Math.max(0, end - start));
  const stale = () => setRows(null);

  async function check(over?: { date: string; start: number; end: number; basis: string; label: string }) {
    const q = over ?? { date, start: range.start, end: range.end, basis: range.basis, label };
    if (!q.date || q.date < today) return toast.error("Pick today or a later date");
    if (q.start >= q.end) return toast.error("The end time must be after the start time");
    setChecking(true);
    const res = await checkAvailabilityAt({ date: q.date, start_min: q.start, end_min: q.end, basis: q.basis, branch_id: branch || null });
    setChecking(false);
    if (!res.ok) return toast.error(res.error);
    const data = res.data!;
    setRows(data);
    setChecked({ date: q.date, start: q.start, end: q.end, label: q.label });
    setPicked((p) => p.filter((id) => data.some((r) => r.hall_id === id && r.available)));
  }

  const selected = (rows ?? []).filter((r) => picked.includes(r.hall_id));
  const branchesPicked = new Set(selected.map((r) => r.branch_id));
  const hallTotal = selected.reduce((s, r) => s + Number(r.price), 0);
  const { ac, eb } = extraCharges(extras);
  const subtotal = hallTotal + ac + eb;
  const discount = Math.min(subtotal, Math.max(0, Number(extras.discount || 0)));
  const t = previewTax(subtotal - discount, tax.components, tax.inclusive);

  async function lookup(mobile = c.mobile) {
    if (mobile.replace(/\D/g, "").length < 7) return;
    setExisting(await findCustomerByMobile(mobile));
  }

  /** Fills the form from a photographed paper order. Everything stays editable and must be checked. */
  function applyOrder(p: OrderPhoto, f: OrderFields | null) {
    setPhoto(p);
    if (!f) { setUnclear([]); return; }
    const notes: string[] = [];
    const warn = [...f.unclear];
    let d = date;
    if (f.event_date && /^\d{4}-\d{2}-\d{2}$/.test(f.event_date)) {
      if (f.event_date < today) warn.push(`Date on the order (${f.event_date}) is in the past; it was not used.`);
      else { d = f.event_date; setDate(d); }
    } else warn.push("No event date could be read.");
    let s0 = start, e0 = end, sl = slot, m = mode;
    const fs = toMin(f.start_time, "down"), fe = toMin(f.end_time, "up");
    if (fs != null && fe != null && fs < fe) {
      s0 = fs; e0 = fe;
      sl = slots.find((x) => x.start_min === fs && x.end_min === fe);
      m = sl?.id ?? CUSTOM;
      setMode(m); setStart(fs); setEnd(fe);
    } else warn.push("No clear from/to time on the order; check the hall-needed time.");
    if (f.mobile) { setExisting(null); lookup(f.mobile); }
    else if (!c.mobile.trim()) setAskMobile({ open: true, value: "", name: f.customer_name });
    setC((x) => ({
      ...x, mobile: f.mobile ?? x.mobile, alt_mobile: f.alt_mobile ?? x.alt_mobile,
      full_name: f.customer_name ?? x.full_name, address: f.address ?? x.address,
    }));
    if (f.event_type) setEv((x) => ({ ...x, event_type: EVENT_TYPES.includes(f.event_type!) ? f.event_type! : "Other" }));
    setExtras((x) => ({
      ...x,
      guest_count: f.guest_count ? String(f.guest_count) : x.guest_count,
      food_service: f.food_service ?? x.food_service,
      referred_by: f.referred_by ?? x.referred_by,
      ac_charge: f.ac_charge != null ? String(f.ac_charge) : x.ac_charge,
      eb_charge: f.eb_charge != null ? String(f.eb_charge) : x.eb_charge,
      discount: f.discount != null ? String(f.discount) : x.discount,
    }));
    if (f.event_type && !EVENT_TYPES.includes(f.event_type)) notes.push(`Function: ${f.event_type}`);
    if (f.advance_paid) notes.push(`Advance on paper order: ${money(f.advance_paid, loc)} (record it as a payment on the invoice)`);
    if (f.total_written) notes.push(`Total written on order: ${money(f.total_written, loc)}`);
    if (f.halls_as_written.length && !f.hall_ids.length) { notes.push(`Hall on order: ${f.halls_as_written.join(", ")}`); warn.push(`Hall "${f.halls_as_written.join(", ")}" didn't match a hall; pick it below.`); }
    if (f.other_notes) notes.push(f.other_notes);
    if (notes.length) setEv((x) => ({ ...x, notes: [x.notes, ...notes].filter(Boolean).join("\n") }));
    if (f.advance_paid) warn.push("An advance is written on the order: record it as a payment after confirming.");
    setUnclear(warn);
    setPicked(f.hall_ids);
    if (d >= today && s0 < e0) check({ date: d, start: s0, end: e0, basis: sl ? sl.price_basis : "hours", label: sl ? sl.name : hoursLabel(e0 - s0) });
    else stale();
  }

  function saveAskedMobile() {
    const v = askMobile.value.trim();
    if (v.replace(/\D/g, "").length < 7) return toast.error("Enter a valid mobile number");
    setC((x) => ({ ...x, mobile: v }));
    setExisting(null);
    lookup(v);
    setUnclear((u) => u.filter((x) => !/^mobile\b/i.test(x)));
    setAskMobile({ open: false, value: "", name: null });
  }

  function confirm() {
    setErrors({});
    if (!rows || !checked) return toast.error("Check availability first");
    if (!selected.length) return toast.error("Select at least one hall");
    if (branchesPicked.size > 1) return toast.error("Halls in one booking must be in the same branch");
    if (!extras.guest_count || Number(extras.guest_count) < 1) { setErrors({ guest_count: "Enter the number of pax" }); return toast.error("Enter the number of pax"); }
    startTransition(async () => {
      let customerId = existing?.id;
      if (!customerId) {
        const cr = await saveCustomer(c);
        if (!cr.ok) { setErrors(cr.fieldErrors ?? {}); toast.error(cr.error); return; }
        customerId = cr.data!.id;
        setExisting({ id: customerId, full_name: cr.data!.full_name });
      } else if (c.alt_mobile.trim() && c.alt_mobile.trim() !== (existing?.alt_mobile ?? "")) {
        const am = await setCustomerAltMobile(customerId, c.alt_mobile.trim());
        if (!am.ok) { setErrors({ alt_mobile: am.error }); toast.error(am.error); return; }
      }
      const when = { ...(slot ? { slot_id: slot.id } : {}), start_min: checked.start, end_min: checked.end };
      const res = await confirmBooking({
        customer_id: customerId, hall_ids: selected.map((r) => r.hall_id), event_date: checked.date, ...when,
        event_type: ev.event_type, notes: ev.notes || null, ...extrasPayload(extras), order_photo_path: photo?.path ?? null,
      });
      if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); if (/not available|just booked/.test(res.error)) check(); return; }
      toast.success("Booking confirmed and invoice issued");
      router.push(`/bookings/${res.data!.booking_id}`);
    });
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
      <div className="grid gap-6">
        <OrderPhotoPicker photo={photo} onRead={applyOrder} onRemove={() => { setPhoto(null); setUnclear([]); }} />
        <Dialog open={askMobile.open} onOpenChange={(open) => setAskMobile((a) => ({ ...a, open }))}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Customer&apos;s mobile number</DialogTitle>
              <DialogDescription>
                The paper order has no mobile number{askMobile.name ? ` for ${askMobile.name}` : ""}. Every booking needs one: type it here.
              </DialogDescription>
            </DialogHeader>
            <form id="ask-mobile" onSubmit={(e) => { e.preventDefault(); saveAskedMobile(); }}>
              <Field label="Mobile number" required>
                <Input autoFocus type="tel" inputMode="tel" placeholder="98xxx xxxxx" value={askMobile.value}
                  onChange={(e) => setAskMobile((a) => ({ ...a, value: e.target.value }))} />
              </Field>
            </form>
            <DialogFooter>
              <Button variant="outline" onClick={() => setAskMobile((a) => ({ ...a, open: false }))}>Later</Button>
              <Button type="submit" form="ask-mobile">Use this number</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {unclear.length > 0 && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-500/40 dark:bg-amber-500/10">
            <div className="flex items-center gap-2 font-medium"><AlertTriangle className="size-4 text-amber-600" /> Check these against the paper</div>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-6 text-xs">{unclear.map((u) => <li key={u}>{u}</li>)}</ul>
          </div>
        )}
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
                  <button key={o.id} type="button" role="radio" aria-checked={mode === o.id} onClick={() => { setMode(o.id); const sl = slots.find((x) => x.id === o.id); if (sl) { setStart(sl.start_min); setEnd(sl.end_min); } stale(); }}
                    className={cn("rounded-lg border px-3 py-2 text-left text-sm transition-colors", mode === o.id ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted")}>
                    <div className="font-medium">{o.title}</div><div className="text-xs text-muted-foreground">{o.sub}</div>
                  </button>
                ))}
              </div>
              <TimeRangeFields className="mt-3" start={start} end={end} onChange={(a, b) => { setStart(a); setEnd(b); stale(); }} />
              {slot && (start !== slot.start_min || end !== slot.end_min) && (
                <p className="mt-1 text-xs text-muted-foreground">Priced as {slot.name} ({BASIS_LABEL[slot.price_basis]}); the hall is reserved {timeRange(start, end)}.</p>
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
              <Input value={c.mobile} onChange={(e) => { setC({ ...c, mobile: e.target.value }); setExisting(null); }} onBlur={() => lookup()} placeholder="+91 98400 12345" inputMode="tel" />
            </Field>
            {existing ? (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-sm text-emerald-800 sm:mt-6">
                <UserCheck className="size-4" /> Existing customer: <span className="font-medium">{existing.full_name}</span>
                <button type="button" className="ml-auto text-xs underline" onClick={() => setExisting(null)}>Not them</button>
              </div>
            ) : (
              <Field label="Full name" error={errors.full_name} required><Input value={c.full_name} onChange={(e) => setC({ ...c, full_name: e.target.value })} /></Field>
            )}
            <Field label="Alternate mobile" error={errors.alt_mobile}>
              <Input value={c.alt_mobile} onChange={(e) => setC({ ...c, alt_mobile: e.target.value })} placeholder={existing?.alt_mobile ?? "Optional"} inputMode="tel" />
            </Field>
            {!existing && <>
              <Field label="Address" error={errors.address} className="sm:col-span-2" required><Input value={c.address} onChange={(e) => setC({ ...c, address: e.target.value })} placeholder="Door no., street, area, city" /></Field>
              <Field label="Email" error={errors.email}><Input type="email" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} /></Field>
            </>}
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Event type"><NativeSelect value={ev.event_type} onChange={(e) => setEv({ ...ev, event_type: e.target.value })}>{EVENT_TYPES.map((x) => <option key={x}>{x}</option>)}</NativeSelect></Field>
          </div>
          <BookingExtrasFields className="mt-4" value={extras} onChange={setExtras} loc={loc} errors={errors} />
          <Field label="Notes" className="mt-4"><Textarea rows={2} value={ev.notes} onChange={(e) => setEv({ ...ev, notes: e.target.value })} /></Field>
        </Section>
      </div>

      <aside className="xl:sticky xl:top-20 xl:self-start">
        <Section title="Summary">
          {checked && <div className="mb-3 text-sm"><div className="font-medium">{dateOnly(checked.date, loc, "long")}</div><div className="text-muted-foreground">{checked.label} · {timeRange(checked.start, checked.end)}</div>{extras.guest_count && <div className="text-muted-foreground">{extras.guest_count} pax{extras.food_service && ` · ${extras.food_service === "buffet" ? "Buffet" : "Dine (served)"}`}</div>}</div>}
          {selected.length === 0 ? <p className="text-sm text-muted-foreground">No halls selected yet.</p> : (
            <div className="space-y-1.5 text-sm">
              {selected.map((r) => <div key={r.hall_id} className="flex justify-between gap-2"><span className="truncate">{r.hall_name}</span><span className="tabular">{money(r.price, loc)}</span></div>)}
              {ac > 0 && <div className="flex justify-between"><span>AC charges</span><span className="tabular">{money(ac, loc)}</span></div>}
              {eb > 0 && <div className="flex justify-between"><span>EB charges</span><span className="tabular">{money(eb, loc)}</span></div>}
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
