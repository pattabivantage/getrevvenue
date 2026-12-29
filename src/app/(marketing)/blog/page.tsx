import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CtaBand, Eyebrow } from "@/components/marketing/bits";
import { POSTS } from "@/content/blog";
import { postDate } from "./post-date";

export const metadata: Metadata = {
  title: "Blog",
  description: "Practical ideas for hall and banquet owners: bookings, pricing, sales follow-up and running a busier venue.",
};

export default function BlogPage() {
  const [lead, ...rest] = POSTS;
  return (
    <>
      <section className="mx-auto max-w-6xl px-5 pb-10 pt-20">
        <Eyebrow>Blog</Eyebrow>
        <h1 className="mt-4 max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Ideas for running a busier venue</h1>
        <p className="mt-5 max-w-2xl text-lg text-muted-foreground">Bookings, pricing and sales, for owners and managers of marriage halls, banquet halls and convention centres.</p>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-20">
        {lead && (
          <Link href={`/blog/${lead.slug}`} className="group grid overflow-hidden rounded-3xl border bg-card md:grid-cols-[1.1fr_1fr]">
            <div className="relative min-h-52 bg-sidebar">
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,oklch(0.78_0.15_70/0.35),transparent_55%),radial-gradient(ellipse_at_bottom_right,oklch(0.6_0.1_195/0.55),transparent_60%)]" />
              <div className="absolute bottom-6 left-6 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white backdrop-blur">{lead.category}</div>
            </div>
            <div className="flex flex-col p-8">
              <div className="text-xs text-muted-foreground">{postDate(lead.date)} · {lead.readMinutes} min read</div>
              <h2 className="mt-3 text-2xl font-semibold leading-snug tracking-tight group-hover:text-primary">{lead.title}</h2>
              <p className="mt-3 leading-relaxed text-muted-foreground">{lead.excerpt}</p>
              <div className="mt-auto flex items-center gap-1 pt-6 text-sm font-medium text-primary">Read article <ArrowRight className="size-4" /></div>
            </div>
          </Link>
        )}
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          {rest.map((p) => (
            <Link key={p.slug} href={`/blog/${p.slug}`} className="group flex flex-col rounded-2xl border bg-card p-7 transition-shadow hover:shadow-md">
              <div className="flex items-center gap-2 text-xs"><span className="font-medium text-primary">{p.category}</span><span className="text-muted-foreground">· {postDate(p.date)} · {p.readMinutes} min read</span></div>
              <h2 className="mt-3 text-xl font-semibold leading-snug group-hover:text-primary">{p.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{p.excerpt}</p>
            </Link>
          ))}
        </div>
      </section>

      <CtaBand />
    </>
  );
}
