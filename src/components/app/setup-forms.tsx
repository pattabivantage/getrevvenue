"use client";
import { useState } from "react";
import { Combine, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, NativeSelect } from "./ui-bits";
import { useAction } from "@/hooks/use-action";
import { saveBranch, saveCombinedHall, saveHall, saveVenue } from "@/lib/actions/setup";
import { VENUE_TYPES } from "@/lib/locale-options";

function Shell({ title, edit, open, setOpen, pending, formId, children, trigger }: { title: string; edit: boolean; open: boolean; setOpen: (o: boolean) => void; pending: boolean; formId: string; children: React.ReactNode; trigger?: React.ReactNode }) {
  return (
    <>
      {edit ? <Button variant="ghost" size="icon-sm" onClick={() => setOpen(true)} aria-label={`Edit`}><Pencil /></Button>
        : trigger ? <Button variant="outline" onClick={() => setOpen(true)}>{trigger}</Button>
        : <Button onClick={() => setOpen(true)}><Plus /> {title}</Button>}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>{edit ? title.replace("Add", "Edit") : title}</DialogTitle></DialogHeader>
          {children}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" form={formId} disabled={pending}>{pending && <Loader2 className="animate-spin" />} Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

type BranchT = { id?: string; name: string; code: string; city: string; state: string; country: string; address: string; phone: string; email: string; is_active: boolean };
export function BranchForm({ initial }: { initial?: Partial<BranchT> & { id: string } }) {
  const [open, setOpen] = useState(false);
  const clean = (o: object) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v ?? ""]));
  const [f, setF] = useState<BranchT>({ name: "", code: "", city: "", state: "", country: "", address: "", phone: "", email: "", is_active: true, ...clean(initial ?? {}) } as BranchT);
  const { run, pending, fieldErrors } = useAction(saveBranch, { success: "Branch saved", onSuccess: () => setOpen(false) });
  const set = (k: keyof BranchT) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Shell title="Add branch" edit={!!initial} open={open} setOpen={setOpen} pending={pending} formId="branch-form">
      <form id="branch-form" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run(f); }}>
        <Field label="Branch name" error={fieldErrors.name} required className="sm:col-span-2"><Input value={f.name} onChange={set("name")} required /></Field>
        <Field label="Code"><Input value={f.code} onChange={set("code")} placeholder="CHN" /></Field>
        <Field label="City"><Input value={f.city} onChange={set("city")} /></Field>
        <Field label="State / region"><Input value={f.state} onChange={set("state")} /></Field>
        <Field label="Country"><Input value={f.country} onChange={set("country")} /></Field>
        <Field label="Address" className="sm:col-span-2"><Input value={f.address} onChange={set("address")} /></Field>
        <Field label="Phone"><Input value={f.phone} onChange={set("phone")} /></Field>
        <Field label="Email" error={fieldErrors.email}><Input type="email" value={f.email} onChange={set("email")} /></Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><Switch checked={f.is_active} onCheckedChange={(v) => setF({ ...f, is_active: !!v })} /> Active</label>
      </form>
    </Shell>
  );
}

type VenueT = { id?: string; branch_id: string; name: string; venue_type: string; address: string; description: string; is_active: boolean };
export function VenueForm({ branches, initial }: { branches: { id: string; name: string }[]; initial?: Partial<VenueT> & { id: string } }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<VenueT>({ branch_id: branches[0]?.id ?? "", name: "", venue_type: "banquet_hall", address: "", description: "", is_active: true, ...Object.fromEntries(Object.entries(initial ?? {}).map(([k, v]) => [k, v ?? ""])) } as VenueT);
  const { run, pending, fieldErrors } = useAction(saveVenue, { success: "Venue saved", onSuccess: () => setOpen(false) });
  return (
    <Shell title="Add venue" edit={!!initial} open={open} setOpen={setOpen} pending={pending} formId="venue-form">
      <form id="venue-form" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run({ ...f, venue_type: f.venue_type as "banquet_hall" }); }}>
        <Field label="Venue name" error={fieldErrors.name} required className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        <Field label="Branch" error={fieldErrors.branch_id}><NativeSelect value={f.branch_id} onChange={(e) => setF({ ...f, branch_id: e.target.value })}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect></Field>
        <Field label="Type"><NativeSelect value={f.venue_type} onChange={(e) => setF({ ...f, venue_type: e.target.value })}>{VENUE_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
        <Field label="Address" className="sm:col-span-2"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
        <Field label="Description" className="sm:col-span-2"><Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><Switch checked={f.is_active} onCheckedChange={(v) => setF({ ...f, is_active: !!v })} /> Active</label>
      </form>
    </Shell>
  );
}

type Band = { hours: string; price: string };
export type PriceBand = { hours: number; price: number };
const toBands = (b: PriceBand[] | null | undefined): Band[] => (b ?? []).map((x) => ({ hours: String(x.hours), price: String(x.price) }));
const fromBands = (b: Band[]) => b.filter((x) => x.hours !== "" || x.price !== "").map((x) => ({ hours: Number(x.hours), price: Number(x.price) }));

/** Prices for custom-hour bookings: "up to N hours costs X". The cheapest band that covers the booking is used. */
function PriceBandsEditor({ bands, onChange, currency, error }: { bands: Band[]; onChange: (b: Band[]) => void; currency: string; error?: string }) {
  return (
    <Field label="Hour bands (custom-hour bookings)" error={error} className="sm:col-span-2"
      hint="A booking for any hours is charged the cheapest band that covers it, or the half-day / full-day price if that is cheaper or no band fits.">
      <div className="space-y-2">
        {bands.map((b, i) => (
          <div key={i} className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Up to</span>
            <Input className="w-20" type="number" min={0.5} max={24} step={0.5} value={b.hours} aria-label="Hours"
              onChange={(e) => onChange(bands.map((x, n) => (n === i ? { ...x, hours: e.target.value } : x)))} />
            <span className="text-muted-foreground">hours</span>
            <Input className="w-36" type="number" min={0} value={b.price} aria-label={`Price (${currency})`} placeholder={currency}
              onChange={(e) => onChange(bands.map((x, n) => (n === i ? { ...x, price: e.target.value } : x)))} />
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove band" onClick={() => onChange(bands.filter((_, n) => n !== i))}><Trash2 /></Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" disabled={bands.length >= 12}
          onClick={() => onChange([...bands, { hours: String(bands.length ? Math.min(24, Number(bands[bands.length - 1].hours || 0) + 2) : 4), price: "" }])}><Plus /> Add band</Button>
      </div>
    </Field>
  );
}

type HallT = { id?: string; venue_id: string; name: string; hall_type: string; capacity_seated: string; capacity_floating: string; price_full_day: string; price_half_day: string; amenities: string; is_active: boolean; bands: Band[] };
export function HallForm({ venues, currency, initial }: { venues: { id: string; name: string; branch: string }[]; currency: string; initial?: { id: string; venue_id: string; name: string; hall_type: string; capacity_seated: number; capacity_floating: number; price_full_day: number; price_half_day: number; amenities: string[]; is_active: boolean; price_bands?: PriceBand[] } }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<HallT>(initial
    ? { id: initial.id, venue_id: initial.venue_id, name: initial.name, hall_type: initial.hall_type, is_active: initial.is_active, capacity_seated: String(initial.capacity_seated), capacity_floating: String(initial.capacity_floating), price_full_day: String(initial.price_full_day), price_half_day: String(initial.price_half_day), amenities: initial.amenities.join(", "), bands: toBands(initial.price_bands) }
    : { venue_id: venues[0]?.id ?? "", name: "", hall_type: "banquet_hall", capacity_seated: "", capacity_floating: "", price_full_day: "", price_half_day: "", amenities: "", is_active: true, bands: [] });
  const { run, pending, fieldErrors } = useAction(saveHall, { success: "Hall saved", onSuccess: () => setOpen(false) });
  const set = (k: keyof HallT) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Shell title="Add hall" edit={!!initial} open={open} setOpen={setOpen} pending={pending} formId="hall-form">
      <form id="hall-form" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
        e.preventDefault();
        const { bands, ...rest } = f;
        run({ ...rest, amenities: f.amenities.split(",").map((a) => a.trim()).filter(Boolean), price_bands: fromBands(bands) });
      }}>
        <Field label="Hall name" error={fieldErrors.name} required className="sm:col-span-2"><Input value={f.name} onChange={set("name")} required /></Field>
        <Field label="Venue" error={fieldErrors.venue_id}><NativeSelect value={f.venue_id} onChange={set("venue_id")}>{venues.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.branch})</option>)}</NativeSelect></Field>
        <Field label="Hall type"><NativeSelect value={f.hall_type} onChange={set("hall_type")}>{VENUE_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
        <Field label="Seated capacity" error={fieldErrors.capacity_seated} required><Input type="number" min={0} value={f.capacity_seated} onChange={set("capacity_seated")} required /></Field>
        <Field label="Floating capacity" error={fieldErrors.capacity_floating} required><Input type="number" min={0} value={f.capacity_floating} onChange={set("capacity_floating")} required /></Field>
        <Field label={`Full-day price (${currency})`} error={fieldErrors.price_full_day} required><Input type="number" min={0} value={f.price_full_day} onChange={set("price_full_day")} required /></Field>
        <Field label={`Half-day price (${currency})`} error={fieldErrors.price_half_day} required><Input type="number" min={0} value={f.price_half_day} onChange={set("price_half_day")} required /></Field>
        <PriceBandsEditor bands={f.bands} onChange={(bands) => setF({ ...f, bands })} currency={currency} error={fieldErrors.price_bands} />
        <Field label="Amenities" hint="Comma separated" className="sm:col-span-2"><Input value={f.amenities} onChange={set("amenities")} placeholder="AC, Stage, Dining hall, Parking" /></Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><Switch checked={f.is_active} onCheckedChange={(v) => setF({ ...f, is_active: !!v })} /> Active (bookable)</label>
      </form>
    </Shell>
  );
}

type PhysicalHall = { id: string; name: string; venue_id: string; venue: string; capacity_seated: number; capacity_floating: number; price_full_day: number; price_half_day: number };
type CombinedT = { id?: string; name: string; component_ids: string[]; capacity_seated: string; capacity_floating: string; price_full_day: string; price_half_day: string; amenities: string; is_active: boolean; bands: Band[] };

/** Create or edit a combined hall: two or more halls of one venue sold together as one. */
export function CombinedHallForm({ halls, currency, initial }: {
  halls: PhysicalHall[]; currency: string;
  initial?: { id: string; name: string; component_ids: string[]; capacity_seated: number; capacity_floating: number; price_full_day: number; price_half_day: number; amenities: string[]; is_active: boolean; price_bands?: PriceBand[] };
}) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<CombinedT>(initial
    ? { id: initial.id, name: initial.name, component_ids: initial.component_ids, is_active: initial.is_active, capacity_seated: String(initial.capacity_seated), capacity_floating: String(initial.capacity_floating), price_full_day: String(initial.price_full_day), price_half_day: String(initial.price_half_day), amenities: initial.amenities.join(", "), bands: toBands(initial.price_bands) }
    : { name: "", component_ids: [], capacity_seated: "", capacity_floating: "", price_full_day: "", price_half_day: "", amenities: "", is_active: true, bands: [] });
  const { run, pending, fieldErrors } = useAction(saveCombinedHall, { success: "Combined hall saved", onSuccess: () => setOpen(false) });
  const set = (k: keyof CombinedT) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const picked = halls.filter((h) => f.component_ids.includes(h.id));
  const venue = picked[0]?.venue_id;
  const sum = (k: "capacity_seated" | "capacity_floating" | "price_full_day" | "price_half_day") => picked.reduce((s, h) => s + Number(h[k]), 0);
  const toggle = (id: string, on: boolean) => {
    const ids = on ? [...f.component_ids, id] : f.component_ids.filter((x) => x !== id);
    const next = halls.filter((h) => ids.includes(h.id));
    // Suggest a name and totals while they are still untouched.
    const auto = !initial && (!f.name || f.name === picked.map((h) => h.name).join(" + "));
    setF({ ...f, component_ids: ids, ...(auto ? { name: next.map((h) => h.name).join(" + ") } : {}) });
  };
  const byVenue = Object.entries(halls.reduce<Record<string, PhysicalHall[]>>((a, h) => ({ ...a, [h.venue]: [...(a[h.venue] ?? []), h] }), {}));
  return (
    <Shell title="Combine halls" edit={!!initial} open={open} setOpen={setOpen} pending={pending} formId="combo-form" trigger={<><Combine /> Combine halls</>}>
      <form id="combo-form" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
        e.preventDefault();
        const { bands, ...rest } = f;
        run({ ...rest, amenities: f.amenities.split(",").map((a) => a.trim()).filter(Boolean), price_bands: fromBands(bands) });
      }}>
        <Field label="Halls to combine" error={fieldErrors.component_ids} hint="Pick two or more halls in the same venue, e.g. halls separated by a removable partition." className="sm:col-span-2">
          <div className="max-h-48 space-y-3 overflow-y-auto rounded-lg border p-3">
            {byVenue.map(([v, hs]) => (
              <div key={v}>
                <div className="mb-1.5 text-xs font-medium text-muted-foreground">{v}</div>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {hs.map((h) => {
                    const disabled = !!venue && h.venue_id !== venue;
                    return (
                      <label key={h.id} className={`flex items-center gap-2 text-sm ${disabled ? "opacity-40" : ""}`}>
                        <Checkbox checked={f.component_ids.includes(h.id)} disabled={disabled} onCheckedChange={(v) => toggle(h.id, !!v)} /> {h.name}
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </Field>
        <Field label="Combined hall name" error={fieldErrors.name} required className="sm:col-span-2"><Input value={f.name} onChange={set("name")} placeholder="Grand Hall" required /></Field>
        <Field label="Seated capacity" error={fieldErrors.capacity_seated} required hint={picked.length > 1 ? `Halls add up to ${sum("capacity_seated")}` : undefined}><Input type="number" min={0} value={f.capacity_seated} onChange={set("capacity_seated")} required /></Field>
        <Field label="Floating capacity" error={fieldErrors.capacity_floating} required hint={picked.length > 1 ? `Halls add up to ${sum("capacity_floating")}` : undefined}><Input type="number" min={0} value={f.capacity_floating} onChange={set("capacity_floating")} required /></Field>
        <Field label={`Full-day price (${currency})`} error={fieldErrors.price_full_day} required hint={picked.length > 1 ? `Separately: ${sum("price_full_day").toLocaleString()}` : undefined}><Input type="number" min={0} value={f.price_full_day} onChange={set("price_full_day")} required /></Field>
        <Field label={`Half-day price (${currency})`} error={fieldErrors.price_half_day} required hint={picked.length > 1 ? `Separately: ${sum("price_half_day").toLocaleString()}` : undefined}><Input type="number" min={0} value={f.price_half_day} onChange={set("price_half_day")} required /></Field>
        <PriceBandsEditor bands={f.bands} onChange={(bands) => setF({ ...f, bands })} currency={currency} error={fieldErrors.price_bands} />
        <Field label="Amenities" hint="Comma separated" className="sm:col-span-2"><Input value={f.amenities} onChange={set("amenities")} placeholder="AC, Stage, Dining hall, Parking" /></Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><Switch checked={f.is_active} onCheckedChange={(v) => setF({ ...f, is_active: !!v })} /> Active (bookable)</label>
        <p className="text-xs text-muted-foreground sm:col-span-2">Booking the combined hall reserves every hall in it. While any of those halls is booked or on hold, the combined hall is unavailable, and the other way round.</p>
      </form>
    </Shell>
  );
}
