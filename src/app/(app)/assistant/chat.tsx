"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowUp, Check, FileText, Loader2, MessageSquarePlus, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { approveProposal, rejectProposal } from "@/lib/actions/ai";
import { money, dateOnly, SLOT_LABEL, type Locale } from "@/lib/format";
import { previewTax } from "@/lib/tax";
import { cn } from "@/lib/utils";
import type { QuotationProposal } from "@/lib/ai/assistant";

type Msg = { id: string; role: "user" | "assistant"; content: string; proposal: QuotationProposal | null; proposal_status: "pending" | "approved" | "rejected" | null };

const PROMPTS = [
  "Summarise how the business is doing this month",
  "Which leads should we follow up today, and why?",
  "Which halls are free next Saturday evening?",
  "List outstanding invoices with the largest balances",
  "Compare collections by branch for the last 3 months",
  "Draft a quotation for the most recent open enquiry, including decoration and veg lunch",
];

export function Chat({ conversations, conversationId, initial, loc, aiReady, tax }: {
  conversations: { id: string; title: string; updated_at: string }[]; conversationId: string | null; initial: Msg[];
  loc: Locale; aiReady: boolean; tax: { components: { name: string; rate: number }[]; inclusive: boolean };
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<Msg[]>(initial);
  const [cid, setCid] = useState(conversationId);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, busy]);

  async function send(text: string) {
    const msg = text.trim();
    if (!msg || busy) return;
    setInput("");
    setMessages((m) => [...m, { id: `tmp-${Date.now()}`, role: "user", content: msg, proposal: null, proposal_status: null }]);
    setBusy(true);
    try {
      const res = await fetch("/api/ai/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversation_id: cid, message: msg }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "The assistant could not answer");
      setMessages((m) => [...m, json.message]);
      if (!cid) { setCid(json.conversation_id); window.history.replaceState(null, "", `/assistant?c=${json.conversation_id}`); router.refresh(); }
    } catch (e) {
      const m = e instanceof Error ? e.message : "Request failed";
      toast.error(m);
      setMessages((x) => [...x, { id: `err-${Date.now()}`, role: "assistant", content: `⚠️ ${m}`, proposal: null, proposal_status: null }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="-my-6 grid h-[calc(100vh-3.5rem)] lg:-mx-8 lg:grid-cols-[260px_1fr]">
      <aside className="hidden flex-col border-r bg-card/60 lg:flex">
        <div className="p-3"><Button variant="outline" className="w-full justify-start" onClick={() => { window.location.href = "/assistant"; }}><MessageSquarePlus /> New conversation</Button></div>
        <div className="flex-1 overflow-y-auto px-2 pb-3">
          {conversations.map((c) => (
            <Link key={c.id} href={`/assistant?c=${c.id}`} className={cn("block truncate rounded-md px-2.5 py-2 text-sm hover:bg-muted", c.id === cid && "bg-muted font-medium")}>{c.title}</Link>
          ))}
          {!conversations.length && <p className="px-2.5 py-2 text-xs text-muted-foreground">No conversations yet.</p>}
        </div>
      </aside>
      <div className="flex min-h-0 flex-col">
        <div className="flex-1 overflow-y-auto px-4 py-6 lg:px-10">
          <div className="mx-auto max-w-3xl space-y-6">
            {!messages.length && (
              <div className="pt-10 text-center">
                <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-primary to-sidebar text-white shadow-lg"><Sparkles className="size-6" /></div>
                <h1 className="mt-4 text-xl font-semibold">AI Business Assistant</h1>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Ask about bookings, enquiries, leads, revenue or availability. It only sees this business&apos;s data, and anything it drafts needs your approval before it&apos;s saved.</p>
                {!aiReady && <p className="mx-auto mt-4 max-w-md rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">AI is not configured on the server. Set the AI provider&apos;s API key to enable it.</p>}
                <div className="mt-6 grid gap-2 sm:grid-cols-2">
                  {PROMPTS.map((p) => <button key={p} onClick={() => send(p)} className="rounded-lg border bg-card px-3 py-2.5 text-left text-sm hover:border-primary hover:text-primary">{p}</button>)}
                </div>
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={cn("flex gap-3", m.role === "user" && "justify-end")}>
                {m.role === "assistant" && <div className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Sparkles className="size-4" /></div>}
                <div className={cn("max-w-[85%] text-sm", m.role === "user" ? "rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-primary-foreground" : "min-w-0 flex-1")}>
                  {m.role === "user" ? m.content : (
                    <div className="prose-chat"><ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown></div>
                  )}
                  {m.proposal && <ProposalCard msg={m} loc={loc} tax={tax} onChange={(s) => setMessages((all) => all.map((x) => x.id === m.id ? { ...x, proposal_status: s } : x))} />}
                </div>
              </div>
            ))}
            {busy && <div className="flex items-center gap-3 text-sm text-muted-foreground"><div className="grid size-7 place-items-center rounded-lg bg-primary/10 text-primary"><Loader2 className="size-4 animate-spin" /></div>Looking at your data…</div>}
            <div ref={end} />
          </div>
        </div>
        <div className="border-t bg-background/80 px-4 py-3 backdrop-blur lg:px-10">
          <form className="mx-auto flex max-w-3xl items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(input); }}>
            <Textarea rows={1} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask anything about your business…" className="max-h-40 min-h-10 resize-none"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }} disabled={!aiReady} />
            <Button type="submit" size="icon-lg" disabled={busy || !input.trim() || !aiReady} aria-label="Send"><ArrowUp /></Button>
          </form>
        </div>
      </div>
    </div>
  );
}

function ProposalCard({ msg, loc, tax, onChange }: { msg: Msg; loc: Locale; tax: { components: { name: string; rate: number }[]; inclusive: boolean }; onChange: (s: "approved" | "rejected") => void }) {
  const router = useRouter();
  const p = msg.proposal!;
  const [busy, setBusy] = useState(false);
  const sub = p.items.reduce((s, i) => s + i.quantity * i.unit_price, 0);
  const t = previewTax(Math.max(0, sub - (p.discount ?? 0)), tax.components, tax.inclusive);
  async function approve() {
    setBusy(true);
    const r = await approveProposal(msg.id);
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success("Quotation saved");
    onChange("approved");
    router.push(`/quotations/${r.data!.id}`);
  }
  async function reject() {
    setBusy(true);
    const r = await rejectProposal(msg.id);
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    onChange("rejected");
  }
  return (
    <div className="mt-3 overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center justify-between border-b bg-accent/60 px-4 py-2.5">
        <div className="flex items-center gap-2 text-sm font-medium"><FileText className="size-4 text-primary" /> Draft quotation · {p.customer_name}</div>
        <span className="text-xs text-muted-foreground">{msg.proposal_status === "pending" ? "Awaiting your approval" : msg.proposal_status === "approved" ? "Approved & saved" : "Rejected"}</span>
      </div>
      <div className="px-4 py-3 text-sm">
        {(p.event_date || p.slot) && <div className="mb-2 text-xs text-muted-foreground">{p.event_date ? dateOnly(p.event_date, loc, "long") : ""} {p.slot ? `· ${SLOT_LABEL[p.slot]}` : ""}</div>}
        <table className="w-full">
          <tbody>{p.items.map((i, n) => <tr key={n} className="border-b last:border-0"><td className="py-1.5">{i.description}</td><td className="py-1.5 text-right text-muted-foreground tabular">{i.quantity} × {money(i.unit_price, loc)}</td><td className="py-1.5 text-right tabular">{money(i.quantity * i.unit_price, loc)}</td></tr>)}</tbody>
        </table>
        <div className="mt-2 space-y-0.5 text-right text-xs text-muted-foreground">
          {p.discount > 0 && <div>Discount −{money(p.discount, loc)}</div>}
          {t.lines.map((l) => <div key={l.name}>{l.name} {l.rate}%: {money(l.amount, loc)}</div>)}
          <div className="text-sm font-semibold text-foreground">Total {money(t.total, loc)}</div>
        </div>
        {p.notes && <p className="mt-2 text-xs text-muted-foreground">{p.notes}</p>}
      </div>
      {msg.proposal_status === "pending" && (
        <div className="flex justify-end gap-2 border-t px-4 py-2.5">
          <Button size="sm" variant="ghost" onClick={reject} disabled={busy}><X /> Reject</Button>
          <Button size="sm" onClick={approve} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Check />} Approve & save quotation</Button>
        </div>
      )}
    </div>
  );
}
