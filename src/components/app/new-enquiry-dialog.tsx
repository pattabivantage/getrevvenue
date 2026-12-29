"use client";
import { useAIEnabled } from "@/components/app/ai-enabled";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, NativeSelect } from "./ui-bits";
import { createEnquiry, findCustomerByMobile, saveCustomer } from "@/lib/actions/crm";
import { useAI } from "@/hooks/use-action";
import { dateOnly, SLOT_LABEL, type Locale } from "@/lib/format";
import { EVENT_TYPES } from "@/lib/locale-options";
import type { EnquiryExtraction } from "@/lib/ai/features";

type Hall = { id: string; name: string; branch_id: string; branch_name: string };

/** Step 2 of the workflow: register the customer (name, mobile, address) and record the enquiry against branch + hall. */
export function NewEnquiryDialog({ open, onOpenChange, hall, date, slot, loc }: {
  open: boolean; onOpenChange: (o: boolean) => void; hall: Hall; date: string; slot: string; loc: Locale;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [existing, setExisting] = useState<{ id: string; full_name: string; address: string } | null>(null);
  const [c, setC] = useState({ full_name: "", mobile: "", address: "", email: "" });
  const [e, setE] = useState({ event_type: "Wedding", guest_count: "", budget: "", message: "" });
  const [raw, setRaw] = useState("");
  const ai = useAI<EnquiryExtraction>();
  const aiOn = useAIEnabled();

  async function lookup() {
    if (c.mobile.replace(/\D/g, "").length < 7) return;
    const found = await findCustomerByMobile(c.mobile);
    setExisting(found);
  }

  async function aiFill() {
    const r = await ai.call("/api/ai/enquiry", { message: raw });
    if (!r) return;
    setC((p) => ({ ...p, full_name: p.full_name || r.customer_name || "", mobile: p.mobile || r.mobile || "" }));
    setE((p) => ({
      ...p,
      event_type: r.event_type && EVENT_TYPES.includes(r.event_type) ? r.event_type : r.event_type ? "Other" : p.event_type,
      guest_count: r.guest_count ? String(r.guest_count) : p.guest_count,
      budget: r.budget ? String(r.budget) : p.budget,
      message: [raw, r.services.length ? `\nServices: ${r.services.join(", ")}` : "", r.special_requirements.length ? `\nNotes: ${r.special_requirements.join("; ")}` : ""].join(""),
    }));
    if (r.event_date && r.event_date !== date) toast.info(`The message mentions ${r.event_date}; this enquiry is for ${date}. Check availability for that date if needed.`);
    toast.success("Fields filled from the message. Review before saving.");
  }

  function submit() {
    setErrors({});
    start(async () => {
      let customerId = existing?.id;
      if (!customerId) {
        const cr = await saveCustomer(c);
        if (!cr.ok) { setErrors(cr.fieldErrors ?? {}); toast.error(cr.error); return; }
        customerId = cr.data!.id;
        setExisting({ id: customerId, full_name: cr.data!.full_name, address: c.address });
      }
      const er = await createEnquiry({
        customer_id: customerId, branch_id: hall.branch_id, hall_id: hall.id, event_date: date, slot: slot as "full_day",
        event_type: e.event_type, guest_count: e.guest_count ? Number(e.guest_count) : null, budget: e.budget ? Number(e.budget) : null,
        message: e.message, create_lead: true, ai_extracted: ai.data ?? null,
      });
      if (!er.ok) { setErrors(er.fieldErrors ?? {}); toast.error(er.error); return; }
      toast.success("Enquiry created");
      router.push(`/enquiries/${er.data!.id}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New enquiry · {hall.name}</DialogTitle>
          <DialogDescription>{hall.branch_name} · {dateOnly(date, loc, "long")} · {SLOT_LABEL[slot]}. Creating an enquiry does not reserve the hall.</DialogDescription>
        </DialogHeader>

        {aiOn && <details className="rounded-lg border bg-muted/30 p-3">
          <summary className="cursor-pointer text-sm font-medium"><Sparkles className="mr-1 inline size-3.5 text-primary" />Paste a WhatsApp / email message and let AI fill the form</summary>
          <Textarea className="mt-3" rows={3} value={raw} onChange={(ev) => setRaw(ev.target.value)} placeholder="Hi, I'm looking for a hall for my daughter's wedding, ~800 guests…" />
          <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={aiFill} disabled={ai.loading || raw.trim().length < 10}>
            {ai.loading ? <Loader2 className="animate-spin" /> : <Sparkles />} Extract details
          </Button>
          {ai.data && <p className="mt-2 text-xs text-muted-foreground"><span className="font-medium text-foreground">AI summary:</span> {ai.data.summary} (urgency: {ai.data.urgency})</p>}
        </details>}

        <div className="grid gap-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Customer</div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Mobile number" error={errors.mobile} required>
              <Input value={c.mobile} onChange={(ev) => { setC({ ...c, mobile: ev.target.value }); setExisting(null); }} onBlur={lookup} placeholder="+91 98400 12345" inputMode="tel" />
            </Field>
            {existing ? (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-sm text-emerald-800 sm:mt-6">
                <UserCheck className="size-4" /> Existing customer: <span className="font-medium">{existing.full_name}</span>
                <button type="button" className="ml-auto text-xs underline" onClick={() => setExisting(null)}>Not them</button>
              </div>
            ) : (
              <Field label="Full name" error={errors.full_name} required><Input value={c.full_name} onChange={(ev) => setC({ ...c, full_name: ev.target.value })} /></Field>
            )}
            {!existing && <>
              <Field label="Address" error={errors.address} className="sm:col-span-2" required><Input value={c.address} onChange={(ev) => setC({ ...c, address: ev.target.value })} placeholder="Door no., street, area, city" /></Field>
              <Field label="Email" error={errors.email}><Input type="email" value={c.email} onChange={(ev) => setC({ ...c, email: ev.target.value })} /></Field>
            </>}
          </div>

          <div className="mt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Event</div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Event type" error={errors.event_type}><NativeSelect value={e.event_type} onChange={(ev) => setE({ ...e, event_type: ev.target.value })}>{EVENT_TYPES.map((t) => <option key={t}>{t}</option>)}</NativeSelect></Field>
            <Field label="Guests" error={errors.guest_count}><Input type="number" min={1} value={e.guest_count} onChange={(ev) => setE({ ...e, guest_count: ev.target.value })} /></Field>
            <Field label={`Budget (${loc.currency})`} error={errors.budget}><Input type="number" min={0} value={e.budget} onChange={(ev) => setE({ ...e, budget: ev.target.value })} /></Field>
            <Field label="Requirements / notes" className="sm:col-span-3"><Textarea rows={3} value={e.message} onChange={(ev) => setE({ ...e, message: ev.target.value })} /></Field>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>Cancel</Button>
          <Button onClick={submit} disabled={pending}>{pending && <Loader2 className="animate-spin" />} Create enquiry</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
