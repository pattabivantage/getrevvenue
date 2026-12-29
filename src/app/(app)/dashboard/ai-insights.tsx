"use client";
import { useAIEnabled } from "@/components/app/ai-enabled";
import { Loader2, Sparkles, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAI } from "@/hooks/use-action";

type Summary = { headline: string; highlights: string[]; risks: string[]; recommendations: string[] };

/** Hidden when AI is off for this business (demo). */
export function AIInsights() {
  return useAIEnabled() ? <AIInsightsInner  /> : null;
}

function AIInsightsInner() {
  const { call, loading, data, error } = useAI<Summary>();
  return (
    <section className="relative overflow-hidden rounded-xl border bg-gradient-to-br from-accent/80 via-card to-amber-50/60 p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-primary" /> AI business summary</h2>
        {data && <Button variant="ghost" size="icon-sm" onClick={() => call("/api/ai/summary", {})} disabled={loading} aria-label="Refresh"><RefreshCw className={loading ? "animate-spin" : ""} /></Button>}
      </div>
      {!data && !loading && (
        <div className="mt-4">
          <p className="text-sm text-muted-foreground">Get a plain-language read of revenue, pipeline and utilisation, with risks and next steps.</p>
          <Button className="mt-4" onClick={() => call("/api/ai/summary", {})}><Sparkles /> Generate summary</Button>
          {error && <p className="mt-3 text-xs text-rose-600">{error}</p>}
        </div>
      )}
      {loading && !data && <div className="mt-6 flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Analysing your business…</div>}
      {data && (
        <div className="mt-3 space-y-3 text-sm">
          <p className="font-medium">{data.headline}</p>
          {[["Highlights", data.highlights, "text-emerald-700"], ["Risks", data.risks, "text-rose-700"], ["Recommended next steps", data.recommendations, "text-primary"]].map(([t, items, c]) =>
            (items as string[]).length ? (
              <div key={t as string}>
                <div className={`text-xs font-semibold ${c}`}>{t as string}</div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">{(items as string[]).map((i) => <li key={i}>{i}</li>)}</ul>
              </div>
            ) : null)}
        </div>
      )}
    </section>
  );
}
