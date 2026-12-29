import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { LinkButton } from "@/components/app/link-button";
import { ProductPreview } from "@/components/marketing/product-preview";
import { CtaBand, Eyebrow, SectionHeading } from "@/components/marketing/bits";
import { AUDIENCES, FAQS, FEATURE_GROUPS, HIGHLIGHTS, STEPS } from "@/lib/marketing";
import { POSTS } from "@/content/blog";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: { absolute: `${BRAND.name}: hall and banquet booking software` },
  description: "Bookings, enquiries, quotations, GST invoices and payments for marriage halls, banquet halls and convention centres, with an AI assistant that knows your venue.",
};

export default function HomePage() {
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_left,oklch(0.6_0.1_195/0.14),transparent_55%),radial-gradient(ellipse_at_top_right,oklch(0.78_0.15_70/0.16),transparent_50%)]" />
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-14 px-5 pb-20 pt-16 lg:grid-cols-[1fr_1.15fr] lg:pt-24">
          <div>
            <Eyebrow>For marriage halls, banquets & convention centres</Eyebrow>
            <h1 className="mt-4 text-4xl font-semibold leading-[1.08] tracking-tight text-balance sm:text-5xl lg:text-[3.4rem]">
              {BRAND.tagline}.
            </h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-muted-foreground text-pretty">
              One place for every enquiry, booking, quotation, invoice and payment across all your halls. No double bookings, no lost leads, no guesswork on price.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <LinkButton href="/demo" size="lg" className="h-11 px-5">Book a free demo <ArrowRight /></LinkButton>
              <LinkButton href="/features" size="lg" variant="outline" className="h-11 px-5">See all features</LinkButton>
            </div>
            <ul className="mt-8 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
              {["Phone, tablet or computer", "GST invoices, or no tax", "Multi-branch and multi-hall", "Team logins with roles"].map((t) => (
                <li key={t} className="flex items-center gap-2"><Check className="size-4 text-primary" />{t}</li>
              ))}
            </ul>
          </div>
          <ProductPreview />
        </div>
      </section>

      {/* Audience strip */}
      <section className="border-y bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-3 px-5 py-6 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">Built for</span>
          {AUDIENCES.map((a) => <span key={a}>{a}</span>)}
        </div>
      </section>

      {/* Highlights */}
      <section className="mx-auto max-w-6xl px-5 py-24">
        <SectionHeading eyebrow="Why venues switch" title="Stop running your halls from a register and a WhatsApp group"
          intro="Everything your front office does today, in one system your whole team shares, with the checks that stop costly mistakes built in." />
        <div className="mt-14 grid gap-6 sm:grid-cols-2">
          {HIGHLIGHTS.map((f) => (
            <div key={f.title} className="rounded-2xl border bg-card p-7 transition-shadow hover:shadow-md">
              <div className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary"><f.icon className="size-5" /></div>
              <h3 className="mt-5 text-lg font-semibold">{f.title}</h3>
              <p className="mt-2 leading-relaxed text-muted-foreground">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="bg-sidebar text-white">
        <div className="mx-auto max-w-6xl px-5 py-24">
          <div className="max-w-2xl">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-gold">How it works</div>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">From first call to final payment</h2>
            <p className="mt-4 text-white/70">The same four steps your team already follows, without the re-typing, the phone calls to check the register, or the calculator.</p>
          </div>
          <ol className="mt-14 grid gap-6 md:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative rounded-2xl border border-white/10 bg-white/[0.04] p-6">
                <div className="grid size-9 place-items-center rounded-full bg-gold font-semibold text-slate-900">{i + 1}</div>
                <h3 className="mt-5 font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/65">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Feature groups */}
      <section className="mx-auto max-w-6xl px-5 py-24">
        <SectionHeading eyebrow="Features" title="Everything a venue business needs" center
          intro="From the front desk to the accounts office, each part of the business works from the same calendar and the same customer records." />
        <div className="mt-14 grid gap-6 md:grid-cols-2">
          {FEATURE_GROUPS.map((g) => (
            <Link key={g.id} href={`/features#${g.id}`} className="group rounded-2xl border bg-card p-7 transition-colors hover:border-primary/40">
              <h3 className="text-lg font-semibold">{g.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{g.intro}</p>
              <ul className="mt-5 grid gap-2 text-sm sm:grid-cols-2">
                {g.features.map((f) => <li key={f.title} className="flex items-center gap-2"><f.icon className="size-4 shrink-0 text-primary" />{f.title}</li>)}
              </ul>
              <div className="mt-6 flex items-center gap-1 text-sm font-medium text-primary">Learn more <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></div>
            </Link>
          ))}
        </div>
      </section>

      {/* Blog teaser */}
      <section className="border-t bg-card">
        <div className="mx-auto max-w-6xl px-5 py-24">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <SectionHeading eyebrow="From the blog" title="Ideas for running a busier venue" />
            <LinkButton href="/blog" variant="outline">All articles <ArrowRight /></LinkButton>
          </div>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {POSTS.slice(0, 3).map((p) => (
              <Link key={p.slug} href={`/blog/${p.slug}`} className="group flex flex-col rounded-2xl border bg-background p-6 transition-shadow hover:shadow-md">
                <div className="text-xs font-medium text-primary">{p.category}</div>
                <h3 className="mt-3 font-semibold leading-snug group-hover:text-primary">{p.title}</h3>
                <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{p.excerpt}</p>
                <div className="mt-auto pt-5 text-xs text-muted-foreground">{p.readMinutes} min read</div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-5 py-24">
        <SectionHeading eyebrow="Questions" title="Frequently asked questions" center />
        <div className="mt-12 divide-y rounded-2xl border bg-card">
          {FAQS.map((f) => (
            <details key={f.q} className="group px-6 py-5 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                {f.q}<span className="text-xl leading-none text-muted-foreground transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 leading-relaxed text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <CtaBand />
    </>
  );
}
