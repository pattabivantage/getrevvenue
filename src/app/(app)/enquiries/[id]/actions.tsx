"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, Clock, FileText, Loader2, MoreHorizontal, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, NativeSelect } from "@/components/app/ui-bits";
import { LinkButton } from "@/components/app/link-button";
import { useAction } from "@/hooks/use-action";
import { confirmBooking, placeHold } from "@/lib/actions/sales";
import { setEnquiryStatus } from "@/lib/actions/crm";
import { money, type Locale } from "@/lib/format";
import { previewTax } from "@/lib/tax";

type Props = {
  loc: Locale;
  enquiry: { id: string; status: string; customer_id: string; hall_id: string; branch_id: string; event_date: string; slot: string; event_type: string; guest_count: number | null };
  hallName: string; price: number; available: boolean; conflict: string | null;
  hold: { id: string; expires_at: string } | null;
  quotes: { id: string; quote_number: string; total: number }[];
  tax: { components: { name: string; rate: number }[]; inclusive: boolean; label: string };
};

export function EnquiryActions(p: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [quoteId, setQuoteId] = useState(p.quotes[0]?.id ?? "");
  const [discount, setDiscount] = useState("0");
  const [dueDays, setDueDays] = useState("7");
  const [notes, setNotes] = useState("");
  const active = ["open", "quoted"].includes(p.enquiry.status);

  const hold = useAction(placeHold);
  const status = useAction(setEnquiryStatus, { success: "Enquiry updated" });
  const book = useAction(confirmBooking, {
    success: "Booking confirmed and invoice generated",
    onSuccess: (d) => router.push(`/invoices/${d!.invoice_id}`),
  });

  const t = previewTax(Math.max(0, p.price - Number(discount || 0)), p.tax.components, p.tax.inclusive);
  const quote = p.quotes.find((q) => q.id === quoteId);

  if (!active) return p.enquiry.status === "converted" ? null : (
    <Button variant="outline" onClick={() => status.run(p.enquiry.id, "open")} disabled={status.pending}>Reopen enquiry</Button>
  );

  return (
    <>
      {p.available && !p.hold && (
        <Button variant="outline" disabled={hold.pending}
          onClick={() => hold.run({ hall_id: p.enquiry.hall_id, date: p.enquiry.event_date, slot: p.enquiry.slot, customer_id: p.enquiry.customer_id, enquiry_id: p.enquiry.id })}>
          {hold.pending ? <Loader2 className="animate-spin" /> : <Clock />} Hold hall
        </Button>
      )}
      <LinkButton variant="outline" href={`/quotations/new?enquiry=${p.enquiry.id}`}><FileText /> Create quotation</LinkButton>
      <Button onClick={() => setOpen(true)} disabled={!p.available} title={p.available ? undefined : p.conflict ?? "Hall unavailable"}>
        <CalendarCheck /> Confirm booking & invoice
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="More actions" />}><MoreHorizontal /></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => status.run(p.enquiry.id, "lost")}><XCircle /> Mark as lost</DropdownMenuItem>
          <DropdownMenuItem onClick={() => status.run(p.enquiry.id, "cancelled")}><XCircle /> Cancel enquiry</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Confirm booking</DialogTitle>
            <DialogDescription>Reserves {p.hallName} and generates the invoice in one step. Availability is re-checked when you confirm.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <Field label="Price from">
              <NativeSelect value={quoteId} onChange={(e) => setQuoteId(e.target.value)}>
                <option value="">Hall price list</option>
                {p.quotes.map((q) => <option key={q.id} value={q.id}>Quotation {q.quote_number} ({money(q.total, p.loc)})</option>)}
              </NativeSelect>
            </Field>
            {!quote && (
              <Field label={`Discount (${p.loc.currency})`}><Input type="number" min={0} max={p.price} value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
            )}
            <div className="grid grid-cols-2 gap-4">
              <Field label="Payment due in (days)"><Input type="number" min={0} max={365} value={dueDays} onChange={(e) => setDueDays(e.target.value)} /></Field>
            </div>
            <Field label="Booking notes"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            <div className="rounded-lg bg-muted/50 p-3 text-sm">
              {quote ? (
                <div className="flex justify-between font-medium"><span>Quotation total</span><span className="tabular">{money(quote.total, p.loc)}</span></div>
              ) : (
                <div className="space-y-1">
                  <div className="flex justify-between"><span>{p.hallName}</span><span className="tabular">{money(p.price, p.loc)}</span></div>
                  {Number(discount) > 0 && <div className="flex justify-between text-muted-foreground"><span>Discount</span><span className="tabular">−{money(discount, p.loc)}</span></div>}
                  {t.lines.map((l) => <div key={l.name} className="flex justify-between text-muted-foreground"><span>{l.name} {l.rate}%</span><span className="tabular">{money(l.amount, p.loc)}</span></div>)}
                  <div className="flex justify-between border-t pt-1 font-semibold"><span>Invoice total</span><span className="tabular">{money(t.total, p.loc)}</span></div>
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={book.pending} onClick={() => book.run({
              customer_id: p.enquiry.customer_id, hall_ids: [p.enquiry.hall_id], event_date: p.enquiry.event_date, slot: p.enquiry.slot as "full_day",
              enquiry_id: p.enquiry.id, quotation_id: quoteId || null, event_type: p.enquiry.event_type, guest_count: p.enquiry.guest_count,
              discount: quote ? undefined : Number(discount || 0), due_days: Number(dueDays || 7), notes: notes || null,
            })}>{book.pending && <Loader2 className="animate-spin" />} Confirm & generate invoice</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
