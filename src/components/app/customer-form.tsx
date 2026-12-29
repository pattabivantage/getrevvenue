"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "./ui-bits";
import { useAction } from "@/hooks/use-action";
import { saveCustomer } from "@/lib/actions/crm";

type C = { id?: string; full_name: string; mobile: string; alt_mobile: string; address: string; email: string; city: string; notes: string };

export function CustomerFormDialog({ initial }: { initial?: Partial<C> & { id: string } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const blank: C = { full_name: "", mobile: "", alt_mobile: "", address: "", email: "", city: "", notes: "" };
  const [f, setF] = useState<C>({ ...blank, ...Object.fromEntries(Object.entries(initial ?? {}).map(([k, v]) => [k, v ?? ""])) } as C);
  const { run, pending, fieldErrors } = useAction(saveCustomer, {
    success: initial ? "Customer updated" : "Customer created",
    onSuccess: (d) => { setOpen(false); if (!initial) router.push(`/customers/${d!.id}`); },
  });
  const set = (k: keyof C) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <Button variant={initial ? "outline" : "default"} onClick={() => setOpen(true)}>{initial ? <><Pencil /> Edit</> : <><Plus /> New customer</>}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>{initial ? "Edit customer" : "New customer"}</DialogTitle></DialogHeader>
          <form id="customer-form" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run(f); }}>
            <Field label="Full name" error={fieldErrors.full_name} required className="sm:col-span-2"><Input value={f.full_name} onChange={set("full_name")} required /></Field>
            <Field label="Mobile" error={fieldErrors.mobile} required><Input value={f.mobile} onChange={set("mobile")} inputMode="tel" required /></Field>
            <Field label="Alternate mobile" error={fieldErrors.alt_mobile}><Input value={f.alt_mobile} onChange={set("alt_mobile")} inputMode="tel" /></Field>
            <Field label="Email" error={fieldErrors.email}><Input type="email" value={f.email} onChange={set("email")} /></Field>
            <Field label="Address" error={fieldErrors.address} required className="sm:col-span-2"><Input value={f.address} onChange={set("address")} required /></Field>
            <Field label="City"><Input value={f.city} onChange={set("city")} /></Field>
            <Field label="Notes" className="sm:col-span-2"><Textarea rows={2} value={f.notes} onChange={set("notes")} /></Field>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" form="customer-form" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
