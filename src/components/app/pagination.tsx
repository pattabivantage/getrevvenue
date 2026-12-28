import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export const PAGE_SIZE = 15;

export function pageRange(sp: Record<string, string | string[] | undefined>) {
  const page = Math.max(1, Number(sp.page) || 1);
  return { page, from: (page - 1) * PAGE_SIZE, to: page * PAGE_SIZE - 1 };
}

export function str(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v)?.trim() || "";
}

/** Escapes a search term for PostgREST or()/ilike filters. */
export function searchTerm(v: string) {
  return v.replace(/[%,()*\\]/g, " ").trim();
}

export function Pagination({ page, total, basePath, sp }: { page: number; total: number; basePath: string; sp: Record<string, string | string[] | undefined> }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && v && k !== "page") q.set(k, v);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const start = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const end = Math.min(total, page * PAGE_SIZE);
  const btn = "inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-medium hover:bg-muted";
  return (
    <div className="flex items-center justify-between border-t px-4 py-3 text-xs text-muted-foreground">
      <span className="tabular">{start}–{end} of {total}</span>
      <div className="flex items-center gap-1.5">
        <Link aria-disabled={page <= 1} className={cn(btn, page <= 1 && "pointer-events-none opacity-40")} href={href(page - 1)}><ChevronLeft className="size-3.5" />Prev</Link>
        <span className="px-1 tabular">Page {page} / {pages}</span>
        <Link aria-disabled={page >= pages} className={cn(btn, page >= pages && "pointer-events-none opacity-40")} href={href(page + 1)}>Next<ChevronRight className="size-3.5" /></Link>
      </div>
    </div>
  );
}
