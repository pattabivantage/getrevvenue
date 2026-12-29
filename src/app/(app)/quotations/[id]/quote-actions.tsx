"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, Loader2, MoreHorizontal, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { BookingExtrasFields, EMPTY_EXTRAS, TimeRangeFields, extraCharges, extrasPayload } from "@/components/app/booking-details";
import { useAction } from "@/hooks/use-action";
import { confirmBooking, setQuotationStatus } from "@/lib/actions/sales";
import { money, type Locale } from "@/lib/format";
import { toast } from "sonner";

export function QuotationActions({ id, status, booked, booking, loc, slotTimes }: {
  id: string; status: string; booked: boolean;
  booking: { customer_id: string; hall_ids: string[]; event_date: string | null; slot: string | null; enquiry_id: string | null; total: number };
  loc: Locale; slotTimes: { start_min: number; end_min: number };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [time, setTime] = useState({ start: slotTimes.start_min, end: slotTimes.end_min });
  const [extras, setExtras] = useState(EMPTY_EXTRAS);
  const st = useAction(setQuotationStatus, { success: "Quotation updated" });
  const book = useAction(confirmBooking, { success: "Booking confirmed and invoice generated", onSuccess: (d) => router.push(`/invoices/${d!.invoice_id}`) });
  if (booked || ["rejected", "expired", "accepted"].includes(status)) return null;
  const canBook = booking.hall_ids.length > 0 && booking.event_date && booking.slot;
  const { ac, eb } = extraCharges(extras);
  return (
    <>
      {status === "draft" && <Button variant="outline" onClick={() => st.run(id, "sent")} disabled={st.pending}><Send /> Mark sent</Button>}
      <Button onClick={() => canBook ? setOpen(true) : toast.error("Add a hall line, event date and slot to this quotation before booking.")}>
        <CalendarCheck /> Accept & book
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="More" />}><MoreHorizontal /></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => st.run(id, "rejected")}>Mark rejected</DropdownMenuItem>
          <DropdownMenuItem onClick={() => st.run(id, "expired")}>Mark expired</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Customer accepted: book it</DialogTitle>
            <DialogDescription>Reserves the hall(s) and generates the invoice at the quotation&apos;s prices and discount. Availability is re-checked when you confirm.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <TimeRangeFields start={time.start} end={time.end} onChange={(start, end) => setTime({ start, end })} />
            <BookingExtrasFields value={extras} onChange={setExtras} loc={loc} errors={book.fieldErrors} showDiscount={false} />
            <div className="rounded-lg bg-muted/50 p-3 text-sm">
              <div className="flex justify-between"><span>Quotation total</span><span className="tabular">{money(booking.total, loc)}</span></div>
              {(ac > 0 || eb > 0) && <div className="mt-1 text-xs text-muted-foreground">Plus AC/EB charges of {money(ac + eb, loc)} and tax on them.</div>}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={book.pending} onClick={() => !(Number(extras.guest_count) >= 1) ? toast.error("Enter the number of pax") : book.run({
              customer_id: booking.customer_id, hall_ids: booking.hall_ids, event_date: booking.event_date!, slot: booking.slot as "full_day",
              start_min: time.start, end_min: time.end, quotation_id: id, enquiry_id: booking.enquiry_id,
              ...extrasPayload(extras, { withDiscount: false }),
            })}>{book.pending && <Loader2 className="animate-spin" />} Confirm booking & invoice</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
