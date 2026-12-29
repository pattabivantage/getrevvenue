import { CalendarCheck, LayoutDashboard, Receipt, Users, Bot, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

/** A drawn preview of the app (not a screenshot): the hall-by-day calendar with a booking being confirmed. */
export function ProductPreview({ className }: { className?: string }) {
  const days = ["Fri 8", "Sat 9", "Sun 10", "Mon 11", "Tue 12"];
  const halls = ["Grand Hall", "Mini Hall", "Grand + Mini", "Lawn"];
  // [hall][day] -> morning/evening cell
  type Cell = { m?: string; e?: string; full?: string; blocked?: boolean };
  // A combined hall is blocked whenever one of its halls is booked, and the other way round.
  const grid: Cell[][] = [
    [{ full: "Wedding" }, { m: "Engagement" }, { blocked: true }, {}, { e: "Reception" }],
    [{ e: "Birthday" }, { m: "Seminar", e: "Hold" }, { blocked: true }, { m: "Party" }, {}],
    [{ blocked: true }, { blocked: true }, { full: "Wedding" }, { blocked: true }, { blocked: true }],
    [{}, { e: "Sangeet" }, {}, {}, { full: "Expo" }],
  ];
  const tone = (label: string | undefined) =>
    !label ? "bg-muted/40" : label === "Hold" ? "bg-amber-100 text-amber-900 ring-1 ring-amber-300" : "bg-primary/90 text-primary-foreground";
  return (
    <div className={cn("relative min-w-0", className)} role="img" aria-label="Illustration of the Getrevvenue booking calendar">
      <div className="overflow-hidden rounded-2xl border bg-card shadow-2xl shadow-primary/10 ring-1 ring-black/5">
        <div className="flex items-center gap-1.5 border-b bg-muted/60 px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-rose-300" /><span className="size-2.5 rounded-full bg-amber-300" /><span className="size-2.5 rounded-full bg-emerald-300" />
          <span className="ml-3 text-[11px] text-muted-foreground">Bookings · By hall</span>
        </div>
        <div className="flex">
          <div className="hidden w-36 shrink-0 space-y-1 bg-sidebar p-3 text-[11px] text-white/70 sm:block">
            {[[LayoutDashboard, "Dashboard"], [CalendarCheck, "Bookings"], [Users, "Enquiries"], [Receipt, "Invoices"], [Bot, "Assistant"]].map(([Icon, l], i) => {
              const I = Icon as typeof LayoutDashboard;
              return <div key={l as string} className={cn("flex items-center gap-2 rounded-md px-2 py-1.5", i === 1 && "bg-white/10 text-white")}><I className="size-3.5" />{l as string}</div>;
            })}
          </div>
          <div className="min-w-0 flex-1 p-3 sm:p-4">
            <div className="mb-3 grid grid-cols-3 gap-2 [&>div]:min-w-0">
              {[["Bookings this month", "38"], ["Collected", "₹14.2L"], ["Utilisation", "71%"]].map(([k, v]) => (
                <div key={k} className="rounded-lg border p-2"><div className="text-[10px] text-muted-foreground">{k}</div><div className="text-sm font-semibold tabular-nums">{v}</div></div>
              ))}
            </div>
            <div className="overflow-hidden rounded-lg border text-[10px]">
              <div className="grid grid-cols-[4.5rem_repeat(5,minmax(0,1fr))] sm:grid-cols-[5.5rem_repeat(5,minmax(0,1fr))] border-b bg-muted/50 font-medium text-muted-foreground">
                <div className="px-2 py-1.5">Hall</div>{days.map((d) => <div key={d} className="px-1 py-1.5 text-center">{d}</div>)}
              </div>
              {halls.map((h, r) => (
                <div key={h} className="grid grid-cols-[4.5rem_repeat(5,minmax(0,1fr))] sm:grid-cols-[5.5rem_repeat(5,minmax(0,1fr))] border-b last:border-0">
                  <div className="truncate px-2 py-2 font-medium">{h}</div>
                  {grid[r].map((c, d) => (
                    <div key={d} className="grid gap-0.5 p-0.5">
                      {c.blocked ? <div className="row-span-2 grid h-full min-h-9 place-items-center rounded bg-[repeating-linear-gradient(135deg,var(--color-muted),var(--color-muted)_4px,transparent_4px,transparent_8px)] text-muted-foreground">Blocked</div>
                        : c.full ? <div className={cn("grid min-h-9 place-items-center rounded px-1 truncate", tone(c.full))}>{c.full}</div>
                        : <>
                            <div className={cn("min-h-4 truncate rounded px-1 leading-4", tone(c.m))}>{c.m}</div>
                            <div className={cn("min-h-4 truncate rounded px-1 leading-4", tone(c.e))}>{c.e}</div>
                          </>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="absolute -bottom-14 right-4 hidden w-64 rounded-xl border bg-card p-3 shadow-xl sm:block">
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
          <div className="text-xs">
            <div className="font-semibold">Booking confirmed</div>
            <div className="mt-0.5 text-muted-foreground">Mini Hall · Mon 11 · 10:00–14:00. Invoice issued: ₹25,000 + GST.</div>
          </div>
        </div>
      </div>
    </div>
  );
}
