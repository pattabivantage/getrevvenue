"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { NativeSelect } from "@/components/app/ui-bits";

export function HallFilter({ halls, value }: { halls: { id: string; name: string }[]; value: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <NativeSelect className="w-48" value={value} aria-label="Filter by hall" onChange={(e) => {
      const p = new URLSearchParams(params.toString());
      if (e.target.value) p.set("hall", e.target.value); else p.delete("hall");
      router.replace(`${pathname}?${p}`);
    }}>
      <option value="">All halls</option>
      {halls.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
    </NativeSelect>
  );
}
