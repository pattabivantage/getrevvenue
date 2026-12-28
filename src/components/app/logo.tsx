import { BRAND } from "@/lib/brand";
import { cn } from "@/lib/utils";

/** Brand mark + name. `tone` picks text colours for dark (sidebar) or light surfaces. */
export function Logo({ tone = "light", tagline = false, size = "md" }: { tone?: "light" | "dark"; tagline?: boolean; size?: "md" | "lg" }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className={cn("grid shrink-0 place-items-center rounded-lg bg-gradient-to-br from-amber-300 to-amber-500 font-bold text-slate-900 shadow-inner", size === "lg" ? "size-9 text-base" : "size-8 text-[13px]")}>G</div>
      <div className="leading-tight">
        <div className={cn("font-semibold tracking-tight", size === "lg" ? "text-lg" : "text-[15px]", tone === "dark" ? "text-white" : "text-foreground")}>{BRAND.name}</div>
        {tagline && <div className={cn("text-[11px]", tone === "dark" ? "text-white/60" : "text-muted-foreground")}>{BRAND.tagline}</div>}
      </div>
    </div>
  );
}
