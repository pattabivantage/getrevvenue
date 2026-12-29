import { ArrowRight } from "lucide-react";
import { LinkButton } from "@/components/app/link-button";
import { cn } from "@/lib/utils";

export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("text-xs font-semibold uppercase tracking-[0.14em] text-primary", className)}>{children}</div>;
}

export function SectionHeading({ eyebrow, title, intro, center }: { eyebrow?: string; title: string; intro?: string; center?: boolean }) {
  return (
    <div className={cn("max-w-2xl", center && "mx-auto text-center")}>
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <h2 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h2>
      {intro && <p className="mt-4 text-base leading-relaxed text-muted-foreground text-pretty">{intro}</p>}
    </div>
  );
}

/** The closing call to action used at the foot of most pages. */
export function CtaBand({ title = "See it with your own halls", body = "A 30-minute walkthrough set up with your branches, halls and prices. No commitment." }: { title?: string; body?: string }) {
  return (
    <section className="px-5 py-20">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-sidebar px-8 py-14 text-white sm:px-14">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,oklch(0.78_0.15_70/0.28),transparent_55%),radial-gradient(ellipse_at_bottom_left,oklch(0.6_0.1_195/0.45),transparent_60%)]" />
        <div className="relative flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl">
            <h2 className="text-3xl font-semibold tracking-tight text-balance">{title}</h2>
            <p className="mt-3 text-white/70">{body}</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-3">
            <LinkButton href="/demo" size="lg" className="h-11 px-5 bg-gold text-slate-900 hover:bg-gold/90">Book a demo <ArrowRight /></LinkButton>
            <LinkButton href="/login" size="lg" variant="outline" className="h-11 px-5 border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white">Log in</LinkButton>
          </div>
        </div>
      </div>
    </section>
  );
}
