"use client";
import { useAIEnabled } from "@/components/app/ai-enabled";
import Link from "next/link";
import { useState } from "react";
import { CalendarDays, Loader2, Plus, Sparkles, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, NativeSelect, StatusBadge } from "@/components/app/ui-bits";
import { useAction, useAI } from "@/hooks/use-action";
import { moveLead, saveLead } from "@/lib/actions/crm";
import { dateOnly, money, titleCase, type Locale } from "@/lib/format";
import { EVENT_TYPES } from "@/lib/locale-options";
import { cn } from "@/lib/utils";

const STAGES = ["new", "contacted", "qualified", "proposal", "negotiation", "won", "lost"] as const;
type Lead = { id: string; title: string; status: (typeof STAGES)[number]; priority: string; event_date: string | null; guest_count: number | null; estimated_value: number | null; next_follow_up: string | null; ai_score: number | null; customer: { full_name: string } | null; assignee: { full_name: string } | null };

export function PipelineBoard({ leads, loc, canEdit, today }: { leads: Lead[]; loc: Locale; canEdit: boolean; today: string }) {
  const move = useAction(moveLead, { success: "Lead moved" });
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4 lg:-mx-8 lg:px-8">
      <div className="flex min-w-max gap-4">
        {STAGES.map((s) => {
          const items = leads.filter((l) => l.status === s);
          const value = items.reduce((sum, l) => sum + Number(l.estimated_value ?? 0), 0);
          return (
            <div key={s} className="w-72 shrink-0">
              <div className="mb-2 flex items-center justify-between px-1">
                <div className="flex items-center gap-2 text-sm font-semibold">{titleCase(s)} <span className="rounded-full bg-muted px-1.5 text-xs font-medium text-muted-foreground">{items.length}</span></div>
                <span className="text-xs text-muted-foreground tabular">{money(value, loc, { compact: true })}</span>
              </div>
              <div className={cn("min-h-40 space-y-2 rounded-xl border border-dashed p-2", s === "won" ? "bg-emerald-50/40" : s === "lost" ? "bg-rose-50/30" : "bg-muted/30")}>
                {items.length === 0 && <p className="py-8 text-center text-xs text-muted-foreground">No leads</p>}
                {items.map((l) => (
                  <div key={l.id} className="rounded-lg border bg-card p-3 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/leads/${l.id}`} className="text-sm font-medium leading-snug hover:text-primary">{l.title}</Link>
                      <StatusBadge status={l.priority} />
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">{l.customer?.full_name}</div>
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {l.event_date && <span className="flex items-center gap-1"><CalendarDays className="size-3" />{dateOnly(l.event_date, loc, "short")}</span>}
                      {l.guest_count && <span className="flex items-center gap-1"><Users className="size-3" />{l.guest_count}</span>}
                      {l.estimated_value && <span className="font-medium text-foreground tabular">{money(l.estimated_value, loc, { compact: true })}</span>}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      {l.next_follow_up && !["won", "lost"].includes(l.status) ? (
                        <span className={cn("text-[11px]", l.next_follow_up < today ? "font-medium text-rose-600" : "text-muted-foreground")}>Follow up {dateOnly(l.next_follow_up, loc, "short")}</span>
                      ) : <span />}
                      {l.ai_score != null && <span className="flex items-center gap-1 text-[11px] font-medium text-primary"><Sparkles className="size-3" />{l.ai_score}</span>}
                    </div>
                    {canEdit && (
                      <NativeSelect value={l.status} disabled={move.pending} aria-label="Move lead" className="mt-2 h-7 text-xs"
                        onChange={(e) => move.run(l.id, e.target.value as Lead["status"])}>
                        {STAGES.map((st) => <option key={st} value={st}>Move to: {titleCase(st)}</option>)}
                      </NativeSelect>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type Ranking = { ranked: { lead_id: string; score: number; priority: string; reason: string }[]; overview: string };

/** Hidden when AI is off for this business (demo). */
export function PrioritizeButton(props: Parameters<typeof PrioritizeButtonInner>[0]) {
  return useAIEnabled() ? <PrioritizeButtonInner {...props} /> : null;
}

function PrioritizeButtonInner({ titles }: { titles: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const ai = useAI<Ranking>();
  return (
    <>
      <Button variant="outline" onClick={() => { setOpen(true); if (!ai.data) ai.call("/api/ai/prioritize", {}); }}><Sparkles /> AI prioritise</Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2"><Sparkles className="size-4 text-primary" /> Suggested priorities</SheetTitle>
            <SheetDescription>Suggestions only. Nothing is changed until you act on a lead.</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-6">
            {ai.loading && <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Ranking open leads…</div>}
            {ai.error && <p className="text-sm text-rose-600">{ai.error}</p>}
            {ai.data && (
              <>
                <p className="mb-4 rounded-lg bg-muted/50 p-3 text-sm">{ai.data.overview}</p>
                <ol className="space-y-2">
                  {ai.data.ranked.map((r, i) => (
                    <li key={r.lead_id} className="rounded-lg border p-3">
                      <div className="flex items-center justify-between">
                        <Link href={`/leads/${r.lead_id}`} className="text-sm font-medium hover:text-primary">#{i + 1} · {titles[r.lead_id] ?? "Lead"}</Link>
                        <span className="flex items-center gap-2"><StatusBadge status={r.priority} /><span className="text-xs font-semibold text-primary">{r.score}</span></span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{r.reason}</p>
                    </li>
                  ))}
                </ol>
                <Button variant="outline" size="sm" className="mt-4" onClick={() => ai.call("/api/ai/prioritize", {})} disabled={ai.loading}>Re-run</Button>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

export function NewLeadDialog({ customers, branches, currency }: { customers: { id: string; full_name: string; mobile: string }[]; branches: { id: string; name: string }[]; currency: string }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ customer_id: "", branch_id: "", title: "", source: "phone", priority: "medium", event_type: "Wedding", event_date: "", guest_count: "", estimated_value: "", next_follow_up: "" });
  const { run, pending, fieldErrors } = useAction(saveLead, { success: "Lead created", onSuccess: () => setOpen(false) });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <Button onClick={() => setOpen(true)}><Plus /> New lead</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>New lead</DialogTitle></DialogHeader>
          <form id="lead-form" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
            e.preventDefault();
            run({ ...f, source: f.source as "phone", priority: f.priority as "medium", branch_id: f.branch_id || null,
              title: f.title || `${f.event_type} – ${customers.find((c) => c.id === f.customer_id)?.full_name ?? ""}`,
              guest_count: f.guest_count ? Number(f.guest_count) : null, estimated_value: f.estimated_value ? Number(f.estimated_value) : null });
          }}>
            <Field label="Customer" error={fieldErrors.customer_id} required className="sm:col-span-2">
              <NativeSelect value={f.customer_id} onChange={set("customer_id")} required>
                <option value="">Select a customer…</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.full_name} · {c.mobile}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Title" hint="Defaults to event type and customer" className="sm:col-span-2"><Input value={f.title} onChange={set("title")} /></Field>
            <Field label="Event type"><NativeSelect value={f.event_type} onChange={set("event_type")}>{EVENT_TYPES.map((t) => <option key={t}>{t}</option>)}</NativeSelect></Field>
            <Field label="Branch"><NativeSelect value={f.branch_id} onChange={set("branch_id")}><option value="">Any</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect></Field>
            <Field label="Source"><NativeSelect value={f.source} onChange={set("source")}>{["walk_in", "phone", "website", "whatsapp", "referral", "instagram", "facebook", "other"].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</NativeSelect></Field>
            <Field label="Priority"><NativeSelect value={f.priority} onChange={set("priority")}>{["low", "medium", "high"].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</NativeSelect></Field>
            <Field label="Event date"><Input type="date" value={f.event_date} onChange={set("event_date")} /></Field>
            <Field label="Guests" error={fieldErrors.guest_count}><Input type="number" min={0} value={f.guest_count} onChange={set("guest_count")} /></Field>
            <Field label={`Estimated value (${currency})`} error={fieldErrors.estimated_value}><Input type="number" min={0} value={f.estimated_value} onChange={set("estimated_value")} /></Field>
            <Field label="Next follow-up"><Input type="date" value={f.next_follow_up} onChange={set("next_follow_up")} /></Field>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" form="lead-form" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Create lead</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
