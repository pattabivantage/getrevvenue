"use client";
import { useState } from "react";
import { Loader2, Printer, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, NativeSelect } from "@/components/app/ui-bits";
import { useAction } from "@/hooks/use-action";
import { recordPayment } from "@/lib/actions/sales";
import { money, type Locale } from "@/lib/format";

export function PrintButton() {
  return <Button variant="outline" onClick={() => window.print()}><Printer /> Print / PDF</Button>;
}

export function RecordPayment({ invoiceId, balance, loc, now }: { invoiceId: string; balance: number; loc: Locale; now: string }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ amount: String(balance), method: "upi", reference: "", paid_at: now, notes: "" });
  const { run, pending, fieldErrors } = useAction(recordPayment, { onSuccess: () => setOpen(false) });
  return (
    <>
      <Button onClick={() => setOpen(true)}><Wallet /> Record payment</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record payment</DialogTitle>
            <DialogDescription>Outstanding balance {money(balance, loc)}. Times are in {loc.timezone}.</DialogDescription>
          </DialogHeader>
          <form id="pay" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); run({ invoice_id: invoiceId, ...f, method: f.method as "upi" }); }}>
            <div className="grid grid-cols-2 gap-4">
              <Field label={`Amount (${loc.currency})`} error={fieldErrors.amount} required><Input type="number" step="0.01" min={0.01} max={balance} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required /></Field>
              <Field label="Method"><NativeSelect value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
                {[["upi", "UPI"], ["cash", "Cash"], ["card", "Card"], ["bank_transfer", "Bank transfer"], ["cheque", "Cheque"], ["other", "Other"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </NativeSelect></Field>
            </div>
            <div className="flex gap-2">
              {[0.25, 0.5, 1].map((r) => <button type="button" key={r} onClick={() => setF({ ...f, amount: (Math.round(balance * r * 100) / 100).toString() })} className="rounded-md border px-2 py-1 text-xs hover:border-primary hover:text-primary">{r === 1 ? "Full balance" : `${r * 100}%`}</button>)}
            </div>
            <Field label="Reference" hint="UTR, cheque no., card last 4…"><Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
            <Field label="Paid on" error={fieldErrors.paid_at}><Input type="datetime-local" value={f.paid_at} max={now} onChange={(e) => setF({ ...f, paid_at: e.target.value })} /></Field>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" form="pay" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Record payment</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
