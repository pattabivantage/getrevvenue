import { Logo } from "@/components/app/logo";
import { BRAND } from "@/lib/brand";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-sidebar p-12 text-white lg:flex lg:flex-col">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,oklch(0.46_0.17_272/0.55),transparent_60%),radial-gradient(ellipse_at_bottom_right,oklch(0.78_0.12_80/0.25),transparent_55%)]" />
        <div className="relative"><Logo tone="dark" size="lg" /></div>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">{BRAND.tagline}.</h2>
          <p className="mt-4 text-sm leading-relaxed text-white/70">
            Availability, enquiries, quotations, bookings and payments for marriage halls, banquet halls and convention
            centres across all your branches — with an AI assistant that knows your business.
          </p>
          <div className="mt-8 grid grid-cols-3 gap-4 text-sm">
            {[["Multi-branch", "Venues & halls"], ["No double bookings", "Transaction-safe"], ["AI assistant", "Human-approved"]].map(([a, b]) => (
              <div key={a} className="rounded-lg border border-white/10 bg-white/5 p-3">
                <div className="font-medium">{a}</div>
                <div className="text-xs text-white/60">{b}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">{children}</div>
    </div>
  );
}
