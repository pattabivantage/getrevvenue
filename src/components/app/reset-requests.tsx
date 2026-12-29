"use client";
import { useState } from "react";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { dismissResetRequest } from "@/lib/actions/password";
import { ResetPasswordDialog } from "@/components/app/password-dialogs";

export type ResetRequest = { id: string; user_id: string; name: string; phone: string; created_at: string; detail?: string };

/** Open "Forgot password" requests, each with Set temporary password and Dismiss. */
export function ResetRequests({ requests }: { requests: ResetRequest[] }) {
  if (!requests.length) return null;
  return (
    <div className="mb-6 rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-500/40 dark:bg-amber-500/10">
      <div className="flex items-center gap-2 text-sm font-semibold"><KeyRound className="size-4 text-amber-600" /> Password reset requests ({requests.length})</div>
      <p className="mt-1 text-xs text-muted-foreground">These people used &quot;Forgot password?&quot; on the sign-in page. Check it&apos;s really them (call the number), then set a temporary password.</p>
      <ul className="mt-3 divide-y rounded-md border bg-card">
        {requests.map((r) => <RequestRow key={r.id} r={r} />)}
      </ul>
    </div>
  );
}

function RequestRow({ r }: { r: ResetRequest }) {
  const [open, setOpen] = useState(false);
  const dismiss = useAction(dismissResetRequest);
  return (
    <li className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
      <div className="min-w-0 flex-1">
        <div className="font-medium">{r.name}</div>
        <div className="text-xs text-muted-foreground">
          <a href={`tel:${r.phone}`} className="hover:underline">{r.phone}</a> · asked {new Date(r.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}{r.detail && <> · {r.detail}</>}
        </div>
      </div>
      <Button size="xs" variant="ghost" disabled={dismiss.pending} onClick={() => dismiss.run(r.id)}>Dismiss</Button>
      <Button size="xs" onClick={() => setOpen(true)}>Set temporary password</Button>
      <ResetPasswordDialog userId={r.user_id} name={r.name} open={open} onOpenChange={setOpen} />
    </li>
  );
}
