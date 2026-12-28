"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function RangeFilter({ from, to }: { from: string; to: string }) {
  const router = useRouter();
  const [f, setF] = useState({ from, to });
  const preset = (monthsBack: number) => {
    const end = new Date();
    const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - monthsBack, 1));
    router.push(`/reports?from=${start.toISOString().slice(0, 10)}&to=${end.toISOString().slice(0, 10)}`);
  };
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (f.from > f.to) return; router.push(`/reports?from=${f.from}&to=${f.to}`); }}>
      <Button type="button" variant="ghost" size="sm" onClick={() => preset(0)}>This month</Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => preset(2)}>3 months</Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => preset(11)}>12 months</Button>
      <Input type="date" className="w-36" value={f.from} max={f.to} onChange={(e) => setF({ ...f, from: e.target.value })} aria-label="From" />
      <span className="text-muted-foreground">–</span>
      <Input type="date" className="w-36" value={f.to} min={f.from} onChange={(e) => setF({ ...f, to: e.target.value })} aria-label="To" />
      <Button type="submit" variant="outline" size="sm">Apply</Button>
    </form>
  );
}
