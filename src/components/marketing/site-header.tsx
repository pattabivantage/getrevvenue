"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { Logo } from "@/components/app/logo";
import { LinkButton } from "@/components/app/link-button";
import { NAV } from "@/lib/marketing";
import { cn } from "@/lib/utils";

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const active = (href: string) => path === href || path.startsWith(`${href}/`);
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5">
        <Link href="/" aria-label="Getrevvenue home" onClick={() => setOpen(false)}><Logo /></Link>
        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href}
              className={cn("rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground", active(n.href) && "font-medium text-foreground")}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex-1" />
        <div className="hidden items-center gap-2 md:flex">
          <LinkButton href="/login" variant="ghost">Log in</LinkButton>
          <LinkButton href="/demo">Book a demo</LinkButton>
        </div>
        <button type="button" className="grid size-9 place-items-center rounded-md md:hidden" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      {open && (
        <nav className="border-t bg-background px-5 pb-5 pt-2 md:hidden" aria-label="Mobile">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="block border-b py-3 text-sm font-medium last:border-0">{n.label}</Link>
          ))}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <LinkButton href="/login" variant="outline" onClick={() => setOpen(false)}>Log in</LinkButton>
            <LinkButton href="/demo" onClick={() => setOpen(false)}>Book a demo</LinkButton>
          </div>
        </nav>
      )}
    </header>
  );
}
