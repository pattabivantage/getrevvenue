"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { NativeSelect } from "@/components/app/ui-bits";

export function HallFilter({ halls, value }: { halls: { id: string; name: string; is_combined: boolean; includes?: string }[]; value: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const singles = halls.filter((h) => !h.is_combined);
  const combos = halls.filter((h) => h.is_combined);
  return (
    <NativeSelect className="w-56" value={value} aria-label="Filter by hall" onChange={(e) => {
      const p = new URLSearchParams(params.toString());
      if (e.target.value) p.set("hall", e.target.value); else p.delete("hall");
      router.replace(`${pathname}?${p}`);
    }}>
      <option value="">All halls</option>
      {combos.length > 0 ? (
        <>
          <optgroup label="Halls">{singles.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</optgroup>
          <optgroup label="Combined halls">{combos.map((h) => <option key={h.id} value={h.id}>{h.name}{h.includes ? ` (${h.includes})` : ""}</option>)}</optgroup>
        </>
      ) : singles.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
    </NativeSelect>
  );
}
