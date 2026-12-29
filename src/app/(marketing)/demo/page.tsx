import type { Metadata } from "next";
import { Suspense } from "react";
import { CalendarCheck, Clock, MessageSquare } from "lucide-react";
import { Eyebrow } from "@/components/marketing/bits";
import { DemoForm } from "./demo-form";

export const metadata: Metadata = {
  title: "Book a demo",
  description: "See Getrevvenue with your own halls. A 30-minute walkthrough, then a price that fits your venue.",
};

export default function DemoPage() {
  return (
    <section className="relative overflow-hidden">
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_left,oklch(0.6_0.1_195/0.12),transparent_55%)]" />
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-14 px-5 py-20 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <Eyebrow>Book a demo · Contact us</Eyebrow>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight text-balance sm:text-5xl">See it working with your own halls</h1>
          <p className="mt-5 max-w-md text-lg text-muted-foreground">Leave your details and we will call you to set up a walkthrough. Questions about pricing, moving your bookings across or anything else are welcome too.</p>
          <ul className="mt-10 space-y-6">
            {[
              [Clock, "30 minutes", "A live walkthrough on a call or video meeting, at a time that suits you."],
              [CalendarCheck, "Your halls, your prices", "We set up your branches and halls so you see your own calendar, not a sample."],
              [MessageSquare, "A clear price", "After the demo we send a quote sized to your venues. No obligation."],
            ].map(([Icon, t, b]) => {
              const I = Icon as typeof Clock;
              return (
                <li key={t as string} className="flex gap-4">
                  <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><I className="size-5" /></div>
                  <div><div className="font-semibold">{t as string}</div><p className="mt-1 text-sm text-muted-foreground">{b as string}</p></div>
                </li>
              );
            })}
          </ul>
        </div>
        <Suspense fallback={<div className="min-h-[34rem] rounded-3xl border bg-card shadow-xl shadow-primary/5" />}><DemoForm /></Suspense>
      </div>
    </section>
  );
}
