"use client";
import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect } from "@/components/app/ui-bits";
import { useAction } from "@/hooks/use-action";
import { completeOnboarding, saveBranch, saveHall, saveVenue } from "@/lib/actions/setup";
import { VENUE_TYPES } from "@/lib/locale-options";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/app/logo";

const STEPS = ["Business", "First branch", "Venue & hall", "Ready"];

type Props = { step: 2 | 3 | 4; tenantName: string; currency: string; branches?: { id: string; name: string }[]; venues?: { id: string; name: string; branch_id: string }[] };

export function OnboardingWizard({ step, tenantName, currency, branches = [], venues = [] }: Props) {
  return (
    <div className="min-h-screen bg-muted/40 px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8"><Logo tagline /></div>
        <ol className="mb-8 grid grid-cols-4 gap-2">
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-col gap-2">
              <div className={cn("h-1.5 rounded-full", i + 1 <= step ? "bg-primary" : "bg-border")} />
              <span className={cn("flex items-center gap-1 text-xs", i + 1 === step ? "font-medium text-foreground" : "text-muted-foreground")}>
                {i + 1 < step && <Check className="size-3 text-primary" />}{s}
              </span>
            </li>
          ))}
        </ol>
        <div className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
          {step === 2 && <BranchStep tenantName={tenantName} />}
          {step === 3 && <HallStep branches={branches} venues={venues} currency={currency} />}
          {step === 4 && <DoneStep tenantName={tenantName} />}
        </div>
      </div>
    </div>
  );
}

function BranchStep({ tenantName }: { tenantName: string }) {
  const [f, setF] = useState({ name: "", city: "", state: "", address: "", phone: "" });
  const { run, pending, fieldErrors } = useAction(saveBranch);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form onSubmit={(e) => { e.preventDefault(); run(f); }} className="grid gap-5">
      <div>
        <h1 className="text-xl font-semibold">Add your first branch</h1>
        <p className="mt-1 text-sm text-muted-foreground">{tenantName} is ready. A branch is a location that runs one or more venues.</p>
      </div>
      <Field label="Branch name" error={fieldErrors.name} required><Input value={f.name} onChange={set("name")} placeholder="e.g. Chennai – Anna Nagar" required /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="City"><Input value={f.city} onChange={set("city")} /></Field>
        <Field label="State / region"><Input value={f.state} onChange={set("state")} /></Field>
        <Field label="Address" className="sm:col-span-2"><Input value={f.address} onChange={set("address")} /></Field>
        <Field label="Phone"><Input value={f.phone} onChange={set("phone")} /></Field>
      </div>
      <div className="flex justify-end"><Button type="submit" size="lg" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Continue</Button></div>
    </form>
  );
}

function HallStep({ branches, venues, currency }: { branches: { id: string; name: string }[]; venues: { id: string; name: string; branch_id: string }[]; currency: string }) {
  const [v, setV] = useState({ branch_id: branches[0]?.id ?? "", name: "", venue_type: "marriage_hall" });
  const [h, setH] = useState({ name: "", capacity_seated: "300", capacity_floating: "500", price_full_day: "", price_half_day: "" });
  const [venueId, setVenueId] = useState<string | null>(venues[0]?.id ?? null);
  const venueAction = useAction(saveVenue, { onSuccess: (d) => setVenueId(d!.id), refresh: false });
  const hallAction = useAction(saveHall);
  const errs = { ...venueAction.fieldErrors, ...hallAction.fieldErrors };

  return (
    <form className="grid gap-5" onSubmit={(e) => {
      e.preventDefault();
      const hall = { ...h, hall_type: v.venue_type, amenities: [] };
      if (venueId) hallAction.run({ ...hall, venue_id: venueId });
      else venueAction.run({ ...v, venue_type: v.venue_type as "marriage_hall" });
    }}>
      <div>
        <h1 className="text-xl font-semibold">{venueId ? "Now add a hall" : "Add a venue and its first hall"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">A venue is a property (e.g. a marriage palace). Halls inside it are what customers book.</p>
      </div>
      {!venueId ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Branch"><NativeSelect value={v.branch_id} onChange={(e) => setV({ ...v, branch_id: e.target.value })}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect></Field>
          <Field label="Venue type"><NativeSelect value={v.venue_type} onChange={(e) => setV({ ...v, venue_type: e.target.value })}>{VENUE_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
          <Field label="Venue name" error={errs.name} className="sm:col-span-2" required><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="e.g. Royal Orchid Palace" required /></Field>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Hall name" error={errs.name} className="sm:col-span-2" required><Input value={h.name} onChange={(e) => setH({ ...h, name: e.target.value })} placeholder="e.g. Grand Durbar Hall" required /></Field>
          <Field label="Seated capacity" error={errs.capacity_seated}><Input type="number" min={0} value={h.capacity_seated} onChange={(e) => setH({ ...h, capacity_seated: e.target.value })} /></Field>
          <Field label="Floating capacity" error={errs.capacity_floating}><Input type="number" min={0} value={h.capacity_floating} onChange={(e) => setH({ ...h, capacity_floating: e.target.value })} /></Field>
          <Field label={`Full-day price (${currency})`} error={errs.price_full_day} required><Input type="number" min={0} value={h.price_full_day} onChange={(e) => setH({ ...h, price_full_day: e.target.value })} required /></Field>
          <Field label={`Half-day price (${currency})`} error={errs.price_half_day} hint="Morning or evening slot" required><Input type="number" min={0} value={h.price_half_day} onChange={(e) => setH({ ...h, price_half_day: e.target.value })} required /></Field>
        </div>
      )}
      <div className="flex justify-end">
        <Button type="submit" size="lg" disabled={venueAction.pending || hallAction.pending}>
          {(venueAction.pending || hallAction.pending) && <Loader2 className="animate-spin" />} {venueId ? "Add hall" : "Continue"}
        </Button>
      </div>
    </form>
  );
}

function DoneStep({ tenantName }: { tenantName: string }) {
  const { run, pending } = useAction(completeOnboarding, { refresh: false, onSuccess: () => { window.location.href = "/dashboard"; } });
  return (
    <div className="py-6 text-center">
      <div className="mx-auto grid size-12 place-items-center rounded-full bg-emerald-50 text-emerald-600"><Check className="size-6" /></div>
      <h1 className="mt-4 text-xl font-semibold">{tenantName} is ready</h1>
      <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">You can add more branches, venues, halls and team members any time from the Setup menu.</p>
      <Button className="mt-6" size="lg" onClick={() => run()} disabled={pending}>{pending && <Loader2 className="animate-spin" />} Go to dashboard</Button>
    </div>
  );
}
