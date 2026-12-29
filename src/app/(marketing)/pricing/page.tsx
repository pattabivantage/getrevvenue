import type { Metadata } from "next";
import { ArrowRight, Check } from "lucide-react";
import { LinkButton } from "@/components/app/link-button";
import { CtaBand, Eyebrow } from "@/components/marketing/bits";
import { FAQS, PLANS } from "@/lib/marketing";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Plans for single venues, multi-branch businesses and enterprise groups. Book a demo for a price that fits your halls.",
};

const INCLUDED = [
  "Unlimited bookings, enquiries and quotations", "GST, VAT or no-tax invoices", "Part payments and balance tracking",
  "Combined halls and custom hours", "Role-based team logins", "Dashboard and reports", "Data kept separate for every business", "Updates included",
];

export default function PricingPage() {
  return (
    <>
      <section className="mx-auto max-w-6xl px-5 pb-10 pt-20 text-center">
        <Eyebrow>Pricing</Eyebrow>
        <h1 className="mx-auto mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">A plan sized to your venues</h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground text-pretty">
          Every venue business is different. Tell us how many branches and halls you run, and after a short demo we will send a price that fits.
        </p>
      </section>

      <section className="mx-auto grid max-w-6xl gap-6 px-5 pb-20 md:grid-cols-3">
        {PLANS.map((p) => {
          const featured = "featured" in p && p.featured;
          return (
            <div key={p.id} className={cn("relative flex flex-col rounded-3xl border bg-card p-8", featured && "border-primary shadow-xl shadow-primary/10 ring-1 ring-primary")}>
              {featured && <div className="absolute -top-3 left-8 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">Most popular</div>}
              <h2 className="text-xl font-semibold">{p.name}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{p.for}</p>
              <div className="mt-6 text-3xl font-semibold tracking-tight">Talk to us</div>
              <p className="mt-1 text-sm text-muted-foreground">Priced for your branches and halls</p>
              <ul className="mt-7 space-y-3 text-sm">
                {p.points.map((pt) => <li key={pt} className="flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{pt}</li>)}
              </ul>
              <div className="mt-auto pt-8">
                <LinkButton href={`/demo?plan=${p.id}`} size="lg" variant={featured ? "default" : "outline"} className="h-11 w-full">
                  Get a price <ArrowRight />
                </LinkButton>
              </div>
            </div>
          );
        })}
      </section>

      <section className="border-y bg-card">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="text-center text-2xl font-semibold tracking-tight">Included in every plan</h2>
          <ul className="mx-auto mt-10 grid max-w-4xl gap-x-8 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {INCLUDED.map((i) => <li key={i} className="flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{i}</li>)}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-5 py-20">
        <h2 className="text-center text-2xl font-semibold tracking-tight">Questions about pricing</h2>
        <div className="mt-10 divide-y rounded-2xl border bg-card">
          {FAQS.slice(0, 4).map((f) => (
            <details key={f.q} className="group px-6 py-5 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                {f.q}<span className="text-xl leading-none text-muted-foreground transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 leading-relaxed text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <CtaBand title="Get a price for your venue" body="Book a demo and we will walk you through the product with your own halls, then send a quote." />
    </>
  );
}
