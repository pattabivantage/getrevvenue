"use client";
import { useState } from "react";
import { Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/app/ui-bits";
import { useAction } from "@/hooks/use-action";
import { cancelBooking } from "@/lib/actions/sales";

export function CancelBooking({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { run, pending } = useAction(cancelBooking, { success: "Booking cancelled", onSuccess: () => setOpen(false) });
  return (
    <>
      <Button variant="destructive" onClick={() => setOpen(true)}><XCircle /> Cancel booking</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel this booking?</DialogTitle>
            <DialogDescription>The hall becomes available again. Unpaid invoices are voided; paid amounts stay on record for refunds.</DialogDescription>
          </DialogHeader>
          <Field label="Reason" required><Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Keep booking</Button>
            <Button variant="destructive" onClick={() => run(id, reason)} disabled={pending || reason.trim().length < 3}>{pending && <Loader2 className="animate-spin" />} Cancel booking</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
