"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { NativeSelect, Section } from "@/components/app/ui-bits";
import { useAction } from "@/hooks/use-action";
import { saveTimeSlots } from "@/lib/actions/setup";
import { hoursLabel, minToTime } from "@/lib/format";

type Slot = { id?: string; name: string; start_min: number; end_min: number; price_basis: string; is_active: boolean; legacy_key?: string | null };

const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };
const BASIS = [["half_day", "Half-day price"], ["full_day", "Full-day price"], ["hours", "By hours (hour bands)"]] as const;

/** The named time slots offered on the booking page. Morning, Evening and Full day can be renamed or re-timed but not removed. */
export function TimeSlotsForm({ initial }: { initial: Slot[] }) {
  const [slots, setSlots] = useState<Slot[]>(initial);
  const { run, pending } = useAction(saveTimeSlots);
  const set = (i: number, patch: Partial<Slot>) => setSlots(slots.map((s, n) => (n === i ? { ...s, ...patch } : s)));
  const move = (i: number, d: number) => { const next = [...slots]; [next[i], next[i + d]] = [next[i + d], next[i]]; setSlots(next); };
  return (
    <form className="mt-6 max-w-4xl" onSubmit={(e) => { e.preventDefault(); run(slots.map((s) => ({ id: s.id, name: s.name, start_min: s.start_min, end_min: s.end_min, price_basis: s.price_basis as "hours", is_active: s.is_active }))); }}>
      <Section title="Time slots" description="Named slots staff can pick when booking. Staff can also book any start and end time; those are priced by each hall's hour bands.">
        <div className="space-y-2">
          <div className="hidden grid-cols-[1fr_7rem_7rem_12rem_4rem_5.5rem] gap-2 px-1 text-xs font-medium text-muted-foreground sm:grid">
            <span>Name</span><span>Starts</span><span>Ends</span><span>Priced as</span><span>Active</span><span />
          </div>
          {slots.map((s, i) => (
            <div key={s.id ?? `new-${i}`} className="grid grid-cols-2 items-center gap-2 rounded-lg border p-2 sm:grid-cols-[1fr_7rem_7rem_12rem_4rem_5.5rem] sm:border-0 sm:p-0">
              <Input value={s.name} onChange={(e) => set(i, { name: e.target.value })} aria-label="Slot name" className="col-span-2 sm:col-span-1" />
              <Input type="time" step={900} value={minToTime(s.start_min)} onChange={(e) => e.target.value && set(i, { start_min: toMin(e.target.value) })} aria-label="Starts" />
              <div className="flex items-center gap-1">
                <Input type="time" step={900} value={s.end_min === 1440 ? "23:59" : minToTime(s.end_min)} aria-label="Ends"
                  onChange={(e) => e.target.value && set(i, { end_min: e.target.value === "23:59" ? 1440 : toMin(e.target.value) })} />
              </div>
              <NativeSelect value={s.price_basis} onChange={(e) => set(i, { price_basis: e.target.value })} aria-label="Priced as">
                {BASIS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </NativeSelect>
              <Switch checked={s.is_active} onCheckedChange={(v) => set(i, { is_active: !!v })} aria-label="Active" />
              <div className="flex justify-end gap-0.5">
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Move down" disabled={i === slots.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove" disabled={!!s.legacy_key}
                  title={s.legacy_key ? "Used by enquiries and quotations; switch it off instead" : undefined}
                  onClick={() => setSlots(slots.filter((_, n) => n !== i))}><Trash2 /></Button>
              </div>
              <div className="col-span-2 -mt-1 px-1 text-[11px] text-muted-foreground sm:col-span-6">
                {s.start_min < s.end_min ? hoursLabel(s.end_min - s.start_min) : <span className="text-rose-600">Ends before it starts</span>}
                {s.legacy_key && " · built-in (used by enquiries and quotations)"}
              </div>
            </div>
          ))}
          <div className="flex flex-wrap gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" disabled={slots.length >= 20}
              onClick={() => setSlots([...slots, { name: "", start_min: 10 * 60, end_min: 14 * 60, price_basis: "hours", is_active: true }])}><Plus /> Add slot</Button>
            <Button type="submit" size="sm" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Save time slots</Button>
          </div>
          <p className="text-xs text-muted-foreground">Times are on the event date; a slot ending at 23:59 runs to midnight. Changing a slot affects new bookings only.</p>
        </div>
      </Section>
    </form>
  );
}
