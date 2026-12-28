"use client";
import { useState } from "react";
import { Building2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, NativeSelect } from "@/components/app/ui-bits";
import { useAction } from "@/hooks/use-action";
import { createBusiness } from "@/lib/actions/platform";
import { CURRENCIES, LOCALES, TAX_PRESETS, TIMEZONES } from "@/lib/locale-options";

const EMPTY = {
  name: "", legal_name: "", tax_id: "", currency: "INR", timezone: "Asia/Kolkata", locale: "en-IN", preset: "in-gst-18",
  owner_name: "", owner_phone: "", owner_password: "",
};

export function NewBusiness() {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(EMPTY);
  const { run, pending, fieldErrors } = useAction(createBusiness, { onSuccess: () => { setOpen(false); setF(EMPTY); } });
  const preset = TAX_PRESETS.find((p) => p.id === f.preset)!;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <Button onClick={() => setOpen(true)}><Building2 /> New business</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>New business</DialogTitle>
            <DialogDescription>Creates the business and its owner&apos;s login. The owner signs in with their mobile number, sets up branches and halls, and adds the rest of their team.</DialogDescription>
          </DialogHeader>
          <form id="business-form" className="grid gap-5" onSubmit={(e) => { e.preventDefault(); run({ ...f, tax_label: preset.tax_label, tax_components: preset.components }); }}>
            <Field label="Business name" error={fieldErrors.name} required><Input value={f.name} onChange={set("name")} placeholder="e.g. Royal Orchid Celebrations" required /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Legal entity name"><Input value={f.legal_name} onChange={set("legal_name")} /></Field>
              <Field label="Tax registration no." hint="GSTIN, TRN, VAT no."><Input value={f.tax_id} onChange={set("tax_id")} /></Field>
              <Field label="Currency" error={fieldErrors.currency}><NativeSelect value={f.currency} onChange={set("currency")}>{CURRENCIES.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</NativeSelect></Field>
              <Field label="Timezone"><NativeSelect value={f.timezone} onChange={set("timezone")}>{TIMEZONES.map((t) => <option key={t}>{t}</option>)}</NativeSelect></Field>
              <Field label="Language & number format"><NativeSelect value={f.locale} onChange={set("locale")}>{LOCALES.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</NativeSelect></Field>
              <Field label="Tax system" hint="The owner can change it in settings"><NativeSelect value={f.preset} onChange={set("preset")}>{TAX_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</NativeSelect></Field>
            </div>
            <div className="border-t pt-4 text-sm font-medium">Business owner</div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Owner's name" error={fieldErrors.owner_name} required><Input value={f.owner_name} onChange={set("owner_name")} required /></Field>
              <Field label="Owner's mobile number" error={fieldErrors.owner_phone} required><Input type="tel" inputMode="tel" placeholder="98xxx xxxxx" value={f.owner_phone} onChange={set("owner_phone")} required /></Field>
              <Field label="Temporary password" error={fieldErrors.owner_password} hint="Not needed if this mobile already has a login" className="sm:col-span-2">
                <Input type="text" autoComplete="off" value={f.owner_password} onChange={set("owner_password")} />
              </Field>
            </div>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" form="business-form" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Create business</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
