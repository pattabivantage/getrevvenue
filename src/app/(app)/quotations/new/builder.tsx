"use client";
import { useAIEnabled } from "@/components/app/ai-enabled";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, NativeSelect, Section } from "@/components/app/ui-bits";
import { useAction, useAI } from "@/hooks/use-action";
import { saveQuotation } from "@/lib/actions/sales";
import { money, type Locale } from "@/lib/format";
import { previewTax } from "@/lib/tax";

type Hall = { id: string; name: string; branch_id: string; price_full_day: number; price_half_day: number; capacity_seated: number };
type Item = { hall_id: string | null; description: string; quantity: number; unit_price: number };
type Enquiry = { id: string; customer_id: string; lead_id: string | null; branch_id: string; hall_id: string; event_date: string; slot: string; guest_count: number | null; budget: number | null; message: string | null } | null;
type Suggestion = { items: Item[]; discount: number; notes: string; rationale: string };

export function QuotationBuilder({ loc, customers, branches, halls, enquiry, tax, defaultBranch, defaultValidUntil }: {
  loc: Locale; customers: { id: string; full_name: string; mobile: string }[]; branches: { id: string; name: string }[];
  halls: Hall[]; enquiry: Enquiry; tax: { components: { name: string; rate: number }[]; inclusive: boolean; label: string }; defaultBranch: string | null; defaultValidUntil: string;
}) {
  const router = useRouter();
  const hallPrice = (h: Hall, slot: string) => Number(slot === "full_day" ? h.price_full_day : h.price_half_day);
  const firstHall = enquiry ? halls.find((h) => h.id === enquiry.hall_id) : undefined;
  const [head, setHead] = useState({
    customer_id: enquiry?.customer_id ?? "", branch_id: enquiry?.branch_id ?? defaultBranch ?? branches[0]?.id ?? "",
    event_date: enquiry?.event_date ?? "", slot: enquiry?.slot ?? "full_day", discount: "0",
    valid_until: defaultValidUntil, notes: "",
  });
  const [items, setItems] = useState<Item[]>(firstHall ? [{ hall_id: firstHall.id, description: `${firstHall.name} – ${(enquiry?.slot ?? "full_day").replace("_", " ")}`, quantity: 1, unit_price: hallPrice(firstHall, enquiry!.slot) }] : []);
  const [services, setServices] = useState(enquiry?.message ?? "");
  const [aiUsed, setAiUsed] = useState(false);
  const ai = useAI<Suggestion>();
  const aiOn = useAIEnabled();
  const save = useAction(saveQuotation, { success: "Quotation saved", onSuccess: (d) => router.push(`/quotations/${d!.id}`), refresh: false });

  const branchHalls = halls.filter((h) => h.branch_id === head.branch_id);
  const subtotal = useMemo(() => items.reduce((s, i) => s + Math.round(Number(i.quantity) * Number(i.unit_price) * 100) / 100, 0), [items]);
  const t = previewTax(Math.max(0, subtotal - Number(head.discount || 0)), tax.components, tax.inclusive);
  const upd = (i: number, patch: Partial<Item>) => setItems(items.map((it, n) => (n === i ? { ...it, ...patch } : it)));

  async function suggest() {
    const hallIds = items.map((i) => i.hall_id).filter(Boolean) as string[];
    if (!hallIds.length) return ai.call("/api/ai/quote", { hall_ids: [] });
    const r = await ai.call("/api/ai/quote", { enquiry_id: enquiry?.id ?? null, hall_ids: hallIds, slot: head.slot, guest_count: enquiry?.guest_count ?? null, budget: enquiry?.budget ?? null, services });
    if (!r) return;
    setItems(r.items);
    setHead((h) => ({ ...h, discount: String(r.discount ?? 0), notes: r.notes }));
    setAiUsed(true);
  }

  function submit(status: "draft" | "sent") {
    save.run({
      customer_id: head.customer_id, branch_id: head.branch_id, enquiry_id: enquiry?.id ?? null, lead_id: enquiry?.lead_id ?? null,
      event_date: head.event_date || null, slot: head.slot as "full_day", discount: Number(head.discount || 0), valid_until: head.valid_until || null,
      notes: head.notes || null, status, ai_generated: aiUsed, items,
    });
  }

  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <div className="space-y-6 xl:col-span-2">
        <Section title="Customer & event">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Customer" error={save.fieldErrors.customer_id} required>
              <NativeSelect value={head.customer_id} onChange={(e) => setHead({ ...head, customer_id: e.target.value })} disabled={!!enquiry}>
                <option value="">Select a customer…</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.full_name} · {c.mobile}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Branch" required>
              <NativeSelect value={head.branch_id} onChange={(e) => { setHead({ ...head, branch_id: e.target.value }); setItems(items.filter((i) => !i.hall_id)); }} disabled={!!enquiry}>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Event date"><Input type="date" value={head.event_date} onChange={(e) => setHead({ ...head, event_date: e.target.value })} /></Field>
            <Field label="Slot">
              <NativeSelect value={head.slot} onChange={(e) => {
                const slot = e.target.value;
                setHead({ ...head, slot });
                setItems(items.map((i) => { const h = halls.find((x) => x.id === i.hall_id); return h ? { ...i, unit_price: hallPrice(h, slot) } : i; }));
              }}>
                <option value="full_day">Full day</option><option value="morning">Morning</option><option value="evening">Evening</option>
              </NativeSelect>
            </Field>
          </div>
        </Section>

        <Section title="Line items" actions={
          <NativeSelect className="w-56" value="" onChange={(e) => {
            const h = halls.find((x) => x.id === e.target.value);
            if (h) setItems([...items, { hall_id: h.id, description: `${h.name} – ${head.slot.replace("_", " ")}`, quantity: 1, unit_price: hallPrice(h, head.slot) }]);
          }}>
            <option value="">+ Add hall…</option>
            {branchHalls.map((h) => <option key={h.id} value={h.id}>{h.name} ({money(hallPrice(h, head.slot), loc)})</option>)}
          </NativeSelect>
        }>
          {aiUsed && <div className="mb-4 flex items-start gap-2 rounded-lg border border-primary/20 bg-accent p-3 text-sm text-accent-foreground"><Sparkles className="mt-0.5 size-4 shrink-0" /><div><span className="font-medium">AI-suggested draft.</span> Review every line before saving. {ai.data?.rationale}</div></div>}
          <div className="space-y-2">
            <div className="hidden grid-cols-[1fr_80px_130px_110px_32px] gap-2 px-1 text-xs text-muted-foreground sm:grid"><span>Description</span><span>Qty</span><span>Rate</span><span className="text-right">Amount</span><span /></div>
            {items.map((it, i) => (
              <div key={i} className="grid grid-cols-[1fr_32px] gap-2 sm:grid-cols-[1fr_80px_130px_110px_32px] sm:items-center">
                <Input value={it.description} onChange={(e) => upd(i, { description: e.target.value })} aria-label="Description" />
                <Input type="number" min={0.01} step="any" value={it.quantity} onChange={(e) => upd(i, { quantity: Number(e.target.value) })} aria-label="Quantity" className="col-start-1 sm:col-start-auto" />
                <Input type="number" min={0} step="any" value={it.unit_price} onChange={(e) => upd(i, { unit_price: Number(e.target.value) })} aria-label="Rate" />
                <div className="text-right text-sm tabular">{money(it.quantity * it.unit_price, loc)}</div>
                <Button variant="ghost" size="icon-sm" onClick={() => setItems(items.filter((_, n) => n !== i))} aria-label="Remove line" className="row-start-1 col-start-2 sm:row-start-auto sm:col-start-auto"><Trash2 /></Button>
              </div>
            ))}
            {!items.length && <p className="py-6 text-center text-sm text-muted-foreground">Add a hall or a service line to begin.</p>}
            <Button variant="outline" size="sm" onClick={() => setItems([...items, { hall_id: null, description: "", quantity: 1, unit_price: 0 }])}><Plus /> Add service line</Button>
            {save.fieldErrors.items && <p className="text-xs text-rose-600">{save.fieldErrors.items}</p>}
          </div>
        </Section>

        {aiOn && <Section title="AI quotation suggestion" description="Describe requested services; AI drafts lines using your hall pricing. Nothing is saved until you click Save.">
          <Textarea rows={3} value={services} onChange={(e) => setServices(e.target.value)} placeholder="e.g. veg lunch for 600, stage decoration, DJ for 3 hours, valet parking" />
          <Button className="mt-3" variant="secondary" onClick={suggest} disabled={ai.loading || !items.some((i) => i.hall_id)}>
            {ai.loading ? <Loader2 className="animate-spin" /> : <Sparkles />} Suggest quotation
          </Button>
          {!items.some((i) => i.hall_id) && <p className="mt-2 text-xs text-muted-foreground">Add at least one hall first.</p>}
        </Section>}
      </div>

      <div className="space-y-6">
        <Section title="Summary" className="xl:sticky xl:top-20">
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span className="tabular">{money(subtotal, loc)}</span></div>
            <div className="flex items-center justify-between gap-4"><span className="text-muted-foreground">Discount</span><Input type="number" min={0} className="h-7 w-32 text-right" value={head.discount} onChange={(e) => setHead({ ...head, discount: e.target.value })} /></div>
            {t.lines.map((l) => <div key={l.name} className="flex justify-between"><span className="text-muted-foreground">{l.name} {l.rate}%</span><span className="tabular">{money(l.amount, loc)}</span></div>)}
            <div className="flex justify-between border-t pt-2 text-base font-semibold"><span>Total</span><span className="tabular">{money(t.total, loc)}</span></div>
          </div>
          <div className="mt-5 grid gap-4">
            <Field label="Valid until"><Input type="date" value={head.valid_until} onChange={(e) => setHead({ ...head, valid_until: e.target.value })} /></Field>
            <Field label="Notes / terms"><Textarea rows={3} value={head.notes} onChange={(e) => setHead({ ...head, notes: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => submit("draft")} disabled={save.pending}>Save draft</Button>
              <Button onClick={() => submit("sent")} disabled={save.pending}>{save.pending && <Loader2 className="animate-spin" />} Save & mark sent</Button>
            </div>
          </div>
        </Section>
      </div>
    </div>
  );
}
