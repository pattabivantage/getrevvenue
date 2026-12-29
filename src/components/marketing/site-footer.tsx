import Link from "next/link";
import { Logo } from "@/components/app/logo";
import { BRAND } from "@/lib/brand";
import { FEATURE_GROUPS } from "@/lib/marketing";

export function SiteFooter() {
  const cols = [
    { title: "Product", links: [{ href: "/features", label: "Features" }, ...FEATURE_GROUPS.map((g) => ({ href: `/features#${g.id}`, label: g.title }))] },
    { title: "Company", links: [{ href: "/pricing", label: "Pricing" }, { href: "/blog", label: "Blog" }, { href: "/demo", label: "Book a demo" }, { href: "/demo", label: "Contact us" }] },
    { title: "Customers", links: [{ href: "/login", label: "Log in" }] },
  ];
  return (
    <footer className="border-t bg-sidebar text-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <Logo tone="dark" tagline />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-white/65">
            Bookings, enquiries, quotations, invoices and payments for marriage halls, banquet halls and convention centres.
          </p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <div className="text-xs font-semibold uppercase tracking-wider text-white/50">{c.title}</div>
            <ul className="mt-4 space-y-2.5 text-sm">
              {c.links.map((l) => <li key={l.label}><Link href={l.href} className="text-white/75 hover:text-white">{l.label}</Link></li>)}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto max-w-6xl px-5 py-5 text-xs text-white/50">© {BRAND.name}. {BRAND.tagline}.</div>
      </div>
    </footer>
  );
}
