"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/app/ui-bits";
import { useAction } from "@/hooks/use-action";
import { changePassword, resetUserPassword } from "@/lib/actions/password";

type OpenProps = { open: boolean; onOpenChange: (open: boolean) => void };

/** The signed-in user changes their own password. */
export function ChangePasswordDialog({ open, onOpenChange }: OpenProps) {
  const EMPTY = { current: "", next: "", confirm: "" };
  const [f, setF] = useState(EMPTY);
  const { run, pending, fieldErrors } = useAction(changePassword, { refresh: false, onSuccess: () => { setF(EMPTY); onOpenChange(false); } });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) setF(EMPTY); onOpenChange(o); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Change password</DialogTitle>
          <DialogDescription>Use at least 8 characters. You stay signed in on this device.</DialogDescription>
        </DialogHeader>
        <form id="change-password" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); run(f); }}>
          <Field label="Current password" error={fieldErrors.current}><Input type="password" autoComplete="current-password" value={f.current} onChange={set("current")} required /></Field>
          <Field label="New password" error={fieldErrors.next}><Input type="password" autoComplete="new-password" value={f.next} onChange={set("next")} required /></Field>
          <Field label="Type the new password again" error={fieldErrors.confirm}><Input type="password" autoComplete="new-password" value={f.confirm} onChange={set("confirm")} required /></Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" form="change-password" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Change password</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** An owner/admin or the platform admin sets a temporary password for someone else. */
export function ResetPasswordDialog({ userId, name, open, onOpenChange }: OpenProps & { userId: string; name: string }) {
  const [password, setPassword] = useState("");
  const { run, pending, fieldErrors } = useAction(resetUserPassword, { onSuccess: () => { setPassword(""); onOpenChange(false); } });
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) setPassword(""); onOpenChange(o); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reset password for {name}</DialogTitle>
          <DialogDescription>Set a temporary password and give it to them in person or by phone. They should change it after signing in (profile menu → Change password).</DialogDescription>
        </DialogHeader>
        <form id={`reset-${userId}`} onSubmit={(e) => { e.preventDefault(); run({ user_id: userId, password }); }}>
          <Field label="Temporary password" error={fieldErrors.password} hint="At least 8 characters">
            <Input type="text" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" form={`reset-${userId}`} disabled={pending}>{pending && <Loader2 className="animate-spin" />} Set password</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
