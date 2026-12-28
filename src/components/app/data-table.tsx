import Link from "next/link";
import { cn } from "@/lib/utils";

/** Server-rendered table. Rows link to a detail page when `href` is given. */
export function DataTable<T>({ rows, columns, href, empty }: {
  rows: T[];
  columns: { header: string; cell: (r: T) => React.ReactNode; className?: string; align?: "right" }[];
  href?: (r: T) => string;
  empty?: React.ReactNode;
}) {
  if (!rows.length) return <div className="p-4">{empty ?? <p className="py-10 text-center text-sm text-muted-foreground">No records match your filters.</p>}</div>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
            {columns.map((c) => <th key={c.header} className={cn("px-4 py-2.5 font-medium whitespace-nowrap", c.align === "right" && "text-right", c.className)}>{c.header}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="group border-b last:border-0 hover:bg-muted/30">
              {columns.map((c, j) => (
                <td key={c.header} className={cn("px-4 py-3 align-middle", c.align === "right" && "text-right tabular", c.className)}>
                  {href && j === 0 ? <Link href={href(r)} className="font-medium text-foreground hover:text-primary hover:underline underline-offset-4">{c.cell(r)}</Link> : c.cell(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TableCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("overflow-hidden rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]", className)}>{children}</div>;
}
