"use client";
import { NativeSelect } from "@/components/app/ui-bits";
import { useAction } from "@/hooks/use-action";
import { setDemoRequestStatus } from "@/lib/actions/demo";

export function DemoStatusSelect({ id, status }: { id: string; status: "new" | "contacted" | "closed" }) {
  const { run, pending } = useAction(setDemoRequestStatus);
  return (
    <NativeSelect className="h-7 w-32 text-xs" value={status} disabled={pending} aria-label="Status"
      onChange={(e) => run(id, e.target.value as typeof status)}>
      <option value="new">New</option><option value="contacted">Contacted</option><option value="closed">Closed</option>
    </NativeSelect>
  );
}
