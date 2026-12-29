"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  LayoutDashboard, CalendarSearch, Sparkles, Inbox, KanbanSquare, Users, FileText, CalendarDays, Receipt,
  Wallet, BarChart3, Building2, Landmark, DoorOpen, Settings, Menu, LogOut, ChevronsUpDown, Plus, UserCog, KeyRound,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOut, switchBranch, switchTenant } from "@/lib/actions/auth";
import { can, ROLE_LABELS, type Role, type Capability } from "@/lib/permissions";
import { initials } from "@/lib/format";
import { toast } from "sonner";
import { LinkButton } from "./link-button";
import { Logo } from "@/components/app/logo";
import { ChangePasswordDialog } from "@/components/app/password-dialogs";
import { AIEnabledProvider } from "@/components/app/ai-enabled";

type NavItem = { href: string; label: string; icon: React.ComponentType<{ className?: string }>; cap?: Capability };
const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Overview", items: [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/availability", label: "Check availability", icon: CalendarSearch },
    { href: "/assistant", label: "AI Assistant", icon: Sparkles },
  ] },
  { group: "Sales", items: [
    { href: "/enquiries", label: "Enquiries", icon: Inbox },
    { href: "/leads", label: "Lead pipeline", icon: KanbanSquare },
    { href: "/customers", label: "Customers", icon: Users },
    { href: "/quotations", label: "Quotations", icon: FileText },
  ] },
  { group: "Operations", items: [
    { href: "/bookings", label: "Booking calendar", icon: CalendarDays },
  ] },
  { group: "Finance", items: [
    { href: "/invoices", label: "Invoices", icon: Receipt },
    { href: "/payments", label: "Payments", icon: Wallet },
    { href: "/reports", label: "Reports", icon: BarChart3 },
  ] },
  { group: "Setup", items: [
    { href: "/branches", label: "Branches", icon: Landmark },
    { href: "/venues", label: "Venues", icon: Building2 },
    { href: "/halls", label: "Halls", icon: DoorOpen },
    { href: "/settings", label: "Business settings", icon: Settings, cap: "admin" },
    { href: "/settings/users", label: "Users & roles", icon: UserCog, cap: "admin" },
  ] },
];

export type ShellProps = {
  user: { full_name: string | null; contact: string; is_super_admin: boolean };
  role: Role;
  tenant: { id: string; name: string; currency: string; is_demo: boolean };
  tenants: { id: string; name: string }[];
  branches: { id: string; name: string }[];
  branchId: string | null;
  children: React.ReactNode;
};

function Brand() {
  return (
    <div className="px-2"><Logo tone="dark" tagline /></div>
  );
}

function Nav({ role, ai, onNavigate }: { role: Role; ai: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const active = (href: string) => pathname === href || (href !== "/settings" && pathname.startsWith(href + "/"));
  return (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {NAV.map((g) => {
        const items = g.items.filter((i) => (!i.cap || can(role, i.cap)) && (ai || i.href !== "/assistant"));
        if (!items.length) return null;
        return (
          <div key={g.group}>
            <div className="mb-1.5 px-2 text-[11px] font-medium uppercase tracking-wider text-sidebar-foreground/45">{g.group}</div>
            <ul className="space-y-0.5">
              {items.map((i) => (
                <li key={i.href}>
                  <Link href={i.href} onClick={onNavigate}
                    className={cn("flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13.5px] transition-colors",
                      active(i.href) ? "bg-sidebar-accent text-white" : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-white")}>
                    <i.icon className={cn("size-4", active(i.href) ? "text-sidebar-primary" : "opacity-70")} />
                    {i.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

export function AppShell({ user, role, tenant, tenants, branches, branchId, children }: ShellProps) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);

  const change = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error ?? "Could not switch");
      router.refresh();
    });

  const sidebar = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-14 items-center border-b border-sidebar-border px-3"><Brand /></div>
      <div className="border-b border-sidebar-border p-3">
        <label className="mb-1 block px-1 text-[11px] uppercase tracking-wider text-sidebar-foreground/45">Business</label>
        <div className="relative">
          <select value={tenant.id} disabled={pending || tenants.length < 2} aria-label="Switch business"
            onChange={(e) => change(() => switchTenant(e.target.value))}
            className="h-9 w-full appearance-none rounded-md border border-sidebar-border bg-sidebar-accent/50 pl-2.5 pr-8 text-sm font-medium text-white outline-none disabled:opacity-100">
            {tenants.map((t) => <option key={t.id} value={t.id} className="text-slate-900">{t.name}</option>)}
          </select>
          <ChevronsUpDown className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 opacity-60" />
        </div>
      </div>
      <Nav role={role} ai={!tenant.is_demo} onNavigate={onNavigate} />
      <div className="border-t border-sidebar-border p-3 text-[11px] text-sidebar-foreground/50">
        Signed in as {ROLE_LABELS[role]}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 lg:block">{sidebar()}</aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/85 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/70 lg:px-6">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger render={<Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" />}>
              <Menu />
            </SheetTrigger>
            <SheetContent side="left" className="w-64 p-0" showCloseButton={false}>
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              {sidebar(() => setMobileOpen(false))}
            </SheetContent>
          </Sheet>

          <div className="hidden min-w-0 items-center gap-2 text-sm sm:flex">
            <span className="truncate font-medium">{tenant.name}</span>
            {tenant.is_demo && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">Demo · AI off</span>}
            <span className="text-muted-foreground">/</span>
          </div>
          <div className="relative">
            <select value={branchId ?? ""} disabled={pending} aria-label="Branch filter"
              onChange={(e) => change(() => switchBranch(e.target.value || null))}
              className="h-8 appearance-none rounded-md border bg-card pl-2.5 pr-8 text-sm outline-none hover:bg-muted">
              <option value="">All branches</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <ChevronsUpDown className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          </div>

          <div className="flex-1" />
          {can(role, "sales") && (
            <>
              <LinkButton size="sm" variant="outline" href="/availability" className="hidden sm:inline-flex">
                <Plus /> New enquiry
              </LinkButton>
              <LinkButton size="sm" href="/bookings/new" className="hidden sm:inline-flex">
                <Plus /> New booking
              </LinkButton>
            </>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-2 rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50" aria-label="Account menu">
              <span className="grid size-8 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{initials(user.full_name || user.contact || "?")}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  <div className="font-medium text-foreground">{user.full_name ?? user.contact}</div>
                  <div className="text-xs font-normal text-muted-foreground">{user.contact}</div>
                  <div className="mt-1 text-xs font-normal text-primary">{ROLE_LABELS[role]}</div>
                </DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              {can(role, "admin") && <DropdownMenuItem onClick={() => router.push("/settings")}><Settings /> Business settings</DropdownMenuItem>}
              {!tenant.is_demo && <DropdownMenuItem onClick={() => setPasswordOpen(true)}><KeyRound /> Change password</DropdownMenuItem>}
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => start(() => signOut())}><LogOut /> Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <ChangePasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} />
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 lg:px-8"><AIEnabledProvider value={!tenant.is_demo}>{children}</AIEnabledProvider></main>
      </div>
    </div>
  );
}
