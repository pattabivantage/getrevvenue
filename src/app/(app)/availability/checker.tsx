"use client";
import { useState } from "react";
import { CalendarSearch, CheckCircle2, Combine, Loader2, Users, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, Field, NativeSelect } from "@/components/app/ui-bits";
import { checkAvailability, type AvailabilityRow } from "@/lib/actions/sales";
import { money, dateOnly, SLOT_LABEL, type Locale } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { NewEnquiryDialog } from "@/components/app/new-enquiry-dialog";
import { LinkButton } from "@/components/app/link-button";

export function AvailabilityChecker({ loc, today, branches, defaultBranch, canCreate, initial }: {
  loc: Locale; today: string; branches: { id: string; name: string }[]; defaultBranch: string | null; canCreate: boolean;
  initial: { date: string; slot: string; rows: AvailabilityRow[] | null };
}) {
  const [date, setDate] = useState(initial.date || today);
  const [slot, setSlot] = useState(initial.slot);
  const [branch, setBranch] = useState(defaultBranch ?? "");
  const [rows, setRows] = useState<AvailabilityRow[] | null>(initial.rows);
  const [checked, setChecked] = useState<{ date: string; slot: string } | null>(initial.rows ? { date: initial.date, slot: initial.slot } : null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<AvailabilityRow | null>(null);

  async function check() {
    if (!date) return toast.error("Pick a date");
    if (date < today) return toast.error("That date is in the past");
    setLoading(true);
    const res = await checkAvailability({ date, slot, branch_id: branch || null });
    setLoading(false);
    if (!res.ok) return toast.error(res.error);
    setRows(res.data!);
    setChecked({ date, slot });
  }

  const free = rows?.filter((r) => r.available).length ?? 0;

  return (
    <div className="grid gap-6">
      <form onSubmit={(e) => { e.preventDefault(); check(); }}
        className="grid items-end gap-4 rounded-xl border bg-card p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:grid-cols-[1fr_1fr_1fr_auto]">
        <Field label="Event date" required><Input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} required /></Field>
        <Field label="Slot">
          <NativeSelect value={slot} onChange={(e) => setSlot(e.target.value)}>
            <option value="full_day">Full day</option><option value="morning">Morning</option><option value="evening">Evening</option>
          </NativeSelect>
        </Field>
        <Field label="Branch">
          <NativeSelect value={branch} onChange={(e) => setBranch(e.target.value)}>
            <option value="">All branches</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </NativeSelect>
        </Field>
        <Button type="submit" size="lg" disabled={loading}>{loading ? <Loader2 className="animate-spin" /> : <CalendarSearch />} Check</Button>
      </form>

      {rows === null ? (
        <EmptyState icon={CalendarSearch} title="Choose a date to begin" description="Availability accounts for confirmed bookings and active temporary holds, across every hall you manage." />
      ) : rows.length === 0 ? (
        <EmptyState icon={XCircle} title="No halls set up" description="Add venues and halls under Setup first." />
      ) : (
        <div>
          <div className="mb-3 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{free} of {rows.length}</span> halls free on {dateOnly(checked!.date, loc, "long")} · {SLOT_LABEL[checked!.slot]}
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {rows.map((r) => (
              <div key={r.hall_id} className={cn("flex flex-col rounded-xl border bg-card p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]", !r.available && "bg-muted/30")}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold">{r.hall_name}</div>
                    <div className="text-xs text-muted-foreground">{r.venue_name} · {r.branch_name}</div>
                    {r.is_combined && <div className="mt-1 inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary"><Combine className="size-3" />{r.includes}</div>}
                  </div>
                  {r.available
                    ? <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20"><CheckCircle2 className="size-3.5" />Available</span>
                    : <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-rose-600/20"><XCircle className="size-3.5" />Unavailable</span>}
                </div>
                <div className="mt-3 flex items-center gap-4 text-sm">
                  <span className="flex items-center gap-1 text-muted-foreground"><Users className="size-3.5" />{r.capacity_seated} seated · {r.capacity_floating} floating</span>
                </div>
                <div className="mt-1 text-lg font-semibold tabular">{money(r.price, loc)} <span className="text-xs font-normal text-muted-foreground">/ {SLOT_LABEL[checked!.slot].toLowerCase()} + tax</span></div>
                {!r.available && <div className="mt-2 text-xs text-rose-700">{r.conflict}</div>}
                <div className="mt-auto pt-4">
                  {r.available && canCreate && (
                    <div className="grid grid-cols-2 gap-2">
                      <Button variant="outline" onClick={() => setSelected(r)}>Create enquiry</Button>
                      <LinkButton href={`/bookings/new?date=${checked!.date}&hall=${r.hall_id}`}>Book now</LinkButton>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {selected && checked && (
        <NewEnquiryDialog open onOpenChange={(o) => !o && setSelected(null)} loc={loc}
          hall={{ id: selected.hall_id, name: selected.hall_name, branch_id: selected.branch_id, branch_name: selected.branch_name }}
          date={checked.date} slot={checked.slot} />
      )}
    </div>
  );
}
