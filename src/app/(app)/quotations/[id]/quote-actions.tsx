"use client";
import { useRouter } from "next/navigation";
import { CalendarCheck, Loader2, MoreHorizontal, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAction } from "@/hooks/use-action";
import { confirmBooking, setQuotationStatus } from "@/lib/actions/sales";
import { toast } from "sonner";

export function QuotationActions({ id, status, booked, booking }: {
  id: string; status: string; booked: boolean;
  booking: { customer_id: string; hall_ids: string[]; event_date: string | null; slot: string | null; enquiry_id: string | null };
}) {
  const router = useRouter();
  const st = useAction(setQuotationStatus, { success: "Quotation updated" });
  const book = useAction(confirmBooking, { success: "Booking confirmed and invoice generated", onSuccess: (d) => router.push(`/invoices/${d!.invoice_id}`) });
  if (booked || ["rejected", "expired", "accepted"].includes(status)) return null;
  const canBook = booking.hall_ids.length > 0 && booking.event_date && booking.slot;
  return (
    <>
      {status === "draft" && <Button variant="outline" onClick={() => st.run(id, "sent")} disabled={st.pending}><Send /> Mark sent</Button>}
      <Button disabled={book.pending} onClick={() => {
        if (!canBook) return toast.error("Add a hall line, event date and slot to this quotation before booking.");
        if (!confirm("Customer accepted? This reserves the hall(s) and generates the invoice.")) return;
        book.run({ customer_id: booking.customer_id, hall_ids: booking.hall_ids, event_date: booking.event_date!, slot: booking.slot as "full_day", quotation_id: id, enquiry_id: booking.enquiry_id });
      }}>{book.pending ? <Loader2 className="animate-spin" /> : <CalendarCheck />} Accept & book</Button>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="More" />}><MoreHorizontal /></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => st.run(id, "rejected")}>Mark rejected</DropdownMenuItem>
          <DropdownMenuItem onClick={() => st.run(id, "expired")}>Mark expired</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
