"use client";
import { useState } from "react";
import { KeyRound, Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, NativeSelect } from "@/components/app/ui-bits";
import { ResetPasswordDialog } from "@/components/app/password-dialogs";
import { useAction } from "@/hooks/use-action";
import { getBusiness, updateBusiness, updateOwner, type BusinessDetails } from "@/lib/actions/platform";
import { CURRENCIES, LOCALES, TIMEZONES } from "@/lib/locale-options";
import { formatPhone } from "@/lib/phone";

const PLANS = [["trial", "Trial"], ["single", "Single venue"], ["growth", "Multi-branch"], ["enterprise", "Enterprise"]] as const;

/** Edit button for a business row on /admin: business details and its owner(s). */
export function EditBusiness({ tenantId, name }: { tenantId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [biz, setBiz] = useState<BusinessDetails | null>(null);

  async function openDialog() {
    setOpen(true);
    setLoading(true);
    const res = await getBusiness(tenantId);
    setLoading(false);
    if (!res.ok) { toast.error(res.error); setOpen(false); return; }
    setBiz(res.data!);
  }

  return (
    <>
      <Button size="xs" variant="ghost" onClick={openDialog} aria-label={`Edit ${name}`}><Pencil /> Edit</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit {biz?.name ?? name}</DialogTitle>
            <DialogDescription>Business details and the owner&apos;s login. The owner can also change tax, prefixes and booking rules in their own Settings.</DialogDescription>
          </DialogHeader>
          {loading || !biz ? (
            <div className="flex justify-center py-10"><Loader2 className="animate-spin text-muted-foreground" /></div>
          ) : (
            <div className="grid gap-6">
              <BusinessForm key={biz.id} biz={biz} />
              <div className="border-t pt-4">
                <div className="mb-3 text-sm font-semibold">Business owner{biz.owners.length > 1 ? "s" : ""}</div>
                {biz.owners.length === 0 && <p className="text-sm text-muted-foreground">This business has no owner.</p>}
                <div className="grid gap-4">
                  {biz.owners.map((o) => <OwnerForm key={o.user_id} tenantId={biz.id} owner={o} />)}
                </div>
              </div>
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Close</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function BusinessForm({ biz }: { biz: BusinessDetails }) {
  const [f, setF] = useState({
    name: biz.name, legal_name: biz.legal_name ?? "", tax_registration_no: biz.tax_registration_no ?? "",
    currency: biz.currency, timezone: biz.timezone, locale: biz.locale, plan: biz.plan as (typeof PLANS)[number][0],
  });
  const { run, pending, fieldErrors } = useAction(updateBusiness);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const currencies = CURRENCIES.some(([c]) => c === f.currency) ? CURRENCIES : [[f.currency, f.currency] as const, ...CURRENCIES];
  const timezones: readonly string[] = (TIMEZONES as readonly string[]).includes(f.timezone) ? TIMEZONES : [f.timezone, ...TIMEZONES];
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); run({ tenant_id: biz.id, ...f }); }}>
      <div className="text-sm font-semibold">Business</div>
      <Field label="Business name" error={fieldErrors.name} required><Input value={f.name} onChange={set("name")} required /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Legal entity name" error={fieldErrors.legal_name}><Input value={f.legal_name} onChange={set("legal_name")} /></Field>
        <Field label="Tax registration no." hint="GSTIN, TRN, VAT no." error={fieldErrors.tax_registration_no}><Input value={f.tax_registration_no} onChange={set("tax_registration_no")} /></Field>
        <Field label="Currency" error={fieldErrors.currency} hint={biz.has_invoices ? "Locked: this business already has invoices" : undefined}>
          <NativeSelect value={f.currency} onChange={set("currency")} disabled={biz.has_invoices}>{currencies.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</NativeSelect>
        </Field>
        <Field label="Timezone"><NativeSelect value={f.timezone} onChange={set("timezone")}>{timezones.map((t) => <option key={t}>{t}</option>)}</NativeSelect></Field>
        <Field label="Language & number format"><NativeSelect value={f.locale} onChange={set("locale")}>{LOCALES.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</NativeSelect></Field>
        <Field label="Plan"><NativeSelect value={f.plan} onChange={set("plan")}>{PLANS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Field>
      </div>
      <div><Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Save business</Button></div>
    </form>
  );
}

function OwnerForm({ tenantId, owner }: { tenantId: string; owner: BusinessDetails["owners"][number] }) {
  const [f, setF] = useState({ full_name: owner.full_name ?? "", phone: owner.phone ? formatPhone(owner.phone) : "" });
  const [resetOpen, setResetOpen] = useState(false);
  const { run, pending, fieldErrors } = useAction(updateOwner);
  const label = owner.full_name ?? formatPhone(owner.phone);
  return (
    <form className="grid gap-3 rounded-lg border p-3" onSubmit={(e) => { e.preventDefault(); run({ tenant_id: tenantId, user_id: owner.user_id, ...f }); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Owner's name" error={fieldErrors.full_name} required><Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} required /></Field>
        <Field label="Mobile number" hint="Their sign-in. The password stays the same." error={fieldErrors.phone} required>
          <Input type="tel" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required />
        </Field>
      </div>
      {owner.status !== "active" && <p className="text-xs text-amber-700">This owner&apos;s membership is {owner.status}.</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Save owner</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setResetOpen(true)}><KeyRound /> Reset password</Button>
      </div>
      <ResetPasswordDialog userId={owner.user_id} name={label} open={resetOpen} onOpenChange={setResetOpen} />
    </form>
  );
}
