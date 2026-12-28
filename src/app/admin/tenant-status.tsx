"use client";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { setTenantStatus } from "@/lib/actions/platform";

export function TenantStatusButton({ id, status }: { id: string; status: string }) {
  const { run, pending } = useAction(setTenantStatus);
  const suspend = status === "active";
  return (
    <Button size="xs" variant={suspend ? "outline" : "default"} disabled={pending}
      onClick={() => { if (!suspend || confirm("Suspend this business? Its users lose access until reactivated.")) run(id, suspend ? "suspended" : "active"); }}>
      {suspend ? "Suspend" : "Reactivate"}
    </Button>
  );
}
