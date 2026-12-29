"use client";
import { useAIEnabled } from "@/components/app/ai-enabled";
import { useState } from "react";
import { Copy, Loader2, Send, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, Section } from "@/components/app/ui-bits";
import { useAction, useAI } from "@/hooks/use-action";
import { addLeadActivity, moveLead } from "@/lib/actions/crm";
import { titleCase } from "@/lib/format";

const STAGES = ["new", "contacted", "qualified", "proposal", "negotiation", "won", "lost"] as const;

export function StageSelect({ id, status }: { id: string; status: string }) {
  const move = useAction(moveLead, { success: "Stage updated" });
  return (
    <NativeSelect className="h-9 w-48" value={status} disabled={move.pending} aria-label="Stage"
      onChange={(e) => {
        const s = e.target.value as (typeof STAGES)[number];
        const reason = s === "lost" ? window.prompt("Why was this lead lost?") ?? undefined : undefined;
        move.run(id, s, reason);
      }}>
      {STAGES.map((s) => <option key={s} value={s}>Stage: {titleCase(s)}</option>)}
    </NativeSelect>
  );
}

export function ActivityComposer({ leadId, initial = "", initialType = "note" }: { leadId: string; initial?: string; initialType?: string }) {
  const [type, setType] = useState(initialType);
  const [content, setContent] = useState(initial);
  const { run, pending, fieldErrors } = useAction(addLeadActivity, { success: "Activity logged", onSuccess: () => setContent("") });
  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); run({ lead_id: leadId, type: type as "note", content }); }}>
      <Textarea rows={2} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Log a call, meeting or note…" aria-invalid={!!fieldErrors.content} />
      <div className="flex items-center gap-2">
        <NativeSelect className="w-36" value={type} onChange={(e) => setType(e.target.value)}>
          {["note", "call", "whatsapp", "email", "meeting"].map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}
        </NativeSelect>
        <Button type="submit" size="sm" disabled={pending || content.trim().length < 2}>{pending ? <Loader2 className="animate-spin" /> : <Send />} Log</Button>
      </div>
    </form>
  );
}

type Insight = { summary: string; score: number; priority: string; reasons: string[]; next_action: string };
type FollowUp = { channel: string; subject: string | null; message: string };

/** Hidden when AI is off for this business (demo). */
export function LeadAI(props: Parameters<typeof LeadAIInner>[0]) {
  return useAIEnabled() ? <LeadAIInner {...props} /> : null;
}

function LeadAIInner({ leadId, canEdit, summary, score }: { leadId: string; canEdit: boolean; summary: string | null; score: number | null }) {
  const router = useRouter();
  const insight = useAI<Insight>();
  const follow = useAI<FollowUp>();
  const [channel, setChannel] = useState("whatsapp");
  const log = useAction(addLeadActivity, { success: "Saved to activity" });

  return (
    <Section title="AI assistant" description="Suggestions are reviewed by you before use">
      <div className="space-y-4 text-sm">
        <div>
          <div className="flex items-center justify-between">
            <span className="font-medium">Summary & score</span>
            {canEdit && <Button size="xs" variant="outline" disabled={insight.loading} onClick={async () => { if (await insight.call("/api/ai/lead", { lead_id: leadId, task: "insight" })) router.refresh(); }}>
              {insight.loading ? <Loader2 className="animate-spin" /> : <Sparkles />} {summary ? "Refresh" : "Analyse"}
            </Button>}
          </div>
          {insight.data ? (
            <div className="mt-2 space-y-2">
              <div className="flex items-center gap-2"><span className="text-2xl font-semibold text-primary tabular">{insight.data.score}</span><span className="text-xs text-muted-foreground">/ 100 likelihood · {insight.data.priority} priority</span></div>
              <p>{insight.data.summary}</p>
              <ul className="list-disc pl-4 text-muted-foreground">{insight.data.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              <p className="rounded-md bg-accent p-2 text-accent-foreground"><span className="font-medium">Next:</span> {insight.data.next_action}</p>
            </div>
          ) : summary ? (
            <div className="mt-2"><span className="text-lg font-semibold text-primary">{score}</span><span className="text-xs text-muted-foreground"> / 100</span><p className="mt-1">{summary}</p></div>
          ) : <p className="mt-1 text-muted-foreground">No analysis yet.</p>}
        </div>
        {canEdit && (
          <div className="border-t pt-4">
            <div className="font-medium">Follow-up message</div>
            <div className="mt-2 flex gap-2">
              <NativeSelect value={channel} onChange={(e) => setChannel(e.target.value)} className="flex-1">
                <option value="whatsapp">WhatsApp</option><option value="email">Email</option><option value="call_script">Call script</option>
              </NativeSelect>
              <Button size="sm" variant="secondary" disabled={follow.loading} onClick={() => follow.call("/api/ai/lead", { lead_id: leadId, task: "followup", channel })}>
                {follow.loading ? <Loader2 className="animate-spin" /> : <Sparkles />} Draft
              </Button>
            </div>
            {follow.data && (
              <div className="mt-3 space-y-2">
                {follow.data.subject && <div className="text-xs text-muted-foreground">Subject: {follow.data.subject}</div>}
                <Textarea rows={7} value={follow.data.message} onChange={(e) => follow.setData({ ...follow.data!, message: e.target.value })} />
                <div className="flex gap-2">
                  <Button size="xs" variant="outline" onClick={() => { navigator.clipboard.writeText(follow.data!.message); toast.success("Copied"); }}><Copy /> Copy</Button>
                  <Button size="xs" variant="outline" disabled={log.pending} onClick={() => log.run({ lead_id: leadId, type: channel === "email" ? "email" : channel === "whatsapp" ? "whatsapp" : "call", content: follow.data!.message })}>Log as sent</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Section>
  );
}
