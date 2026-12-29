import type { Metadata } from "next";
import { Check } from "lucide-react";
import { CtaBand, Eyebrow } from "@/components/marketing/bits";
import { FEATURE_GROUPS } from "@/lib/marketing";

export const metadata: Metadata = {
  title: "Features",
  description: "Live hall availability, custom-hour bookings, combined halls, enquiries and leads, quotations, GST invoices, payments, reports and an AI assistant.",
};

export default function FeaturesPage() {
  return (
    <>
      <section className="border-b bg-[radial-gradient(ellipse_at_top,oklch(0.6_0.1_195/0.12),transparent_60%)]">
        <div className="mx-auto max-w-6xl px-5 py-20 text-center">
          <Eyebrow>Features</Eyebrow>
          <h1 className="mx-auto mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Built around how a venue actually runs</h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground text-pretty">From the first enquiry to the last payment, across every branch and every hall.</p>
          <nav className="mt-10 flex flex-wrap justify-center gap-2" aria-label="Feature sections">
            {FEATURE_GROUPS.map((g) => (
              <a key={g.id} href={`#${g.id}`} className="rounded-full border bg-card px-4 py-1.5 text-sm hover:border-primary/40 hover:text-primary">{g.title}</a>
            ))}
          </nav>
        </div>
      </section>

      {FEATURE_GROUPS.map((g, i) => (
        <section key={g.id} id={g.id} className={i % 2 ? "scroll-mt-20 bg-card" : "scroll-mt-20"}>
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-5 py-20 lg:grid-cols-[1fr_2fr]">
            <div className="lg:sticky lg:top-24 lg:self-start">
              <h2 className="text-3xl font-semibold tracking-tight">{g.title}</h2>
              <p className="mt-4 leading-relaxed text-muted-foreground">{g.intro}</p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              {g.features.map((f) => (
                <div key={f.title} className="rounded-2xl border bg-background p-6">
                  <div className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><f.icon className="size-5" /></div>
                  <h3 className="mt-4 font-semibold">{f.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
                  {f.points && (
                    <ul className="mt-4 space-y-1.5 text-sm">
                      {f.points.map((p) => <li key={p} className="flex items-center gap-2"><Check className="size-4 text-primary" />{p}</li>)}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      ))}

      <CtaBand />
    </>
  );
}
