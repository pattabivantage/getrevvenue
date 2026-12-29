"use client";
import { useState } from "react";
import { KeyRound, Loader2, Pencil, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, NativeSelect } from "@/components/app/ui-bits";
import { useAction } from "@/hooks/use-action";
import { addMember, removeMember, updateMember } from "@/lib/actions/team";
import { ROLE_LABELS, type Role } from "@/lib/permissions";
import { BRAND } from "@/lib/brand";
import { ResetPasswordDialog } from "@/components/app/password-dialogs";

const roleOptions = (isOwner: boolean) => (Object.keys(ROLE_LABELS) as Role[]).filter((r) => isOwner || r !== "business_owner");

export function AddMember({ branches, isOwner }: { branches: { id: string; name: string }[]; isOwner: boolean }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ full_name: "", phone: "", role_key: "sales_executive" as Role, branch_id: "", password: "" });
  const { run, pending, fieldErrors } = useAction(addMember, { onSuccess: () => setOpen(false) });
  return (
    <>
      <Button onClick={() => setOpen(true)}><UserPlus /> Add member</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add team member</DialogTitle><DialogDescription>If the mobile number already has a {BRAND.name} login, they are added to this business; otherwise a login is created with the temporary password.</DialogDescription></DialogHeader>
          <form id="member-form" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); run({ ...f, branch_id: f.branch_id || null }); }}>
            <Field label="Full name" error={fieldErrors.full_name} required><Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
            <Field label="Mobile number" error={fieldErrors.phone} hint="They sign in with this number" required><Input type="tel" inputMode="tel" placeholder="98xxx xxxxx" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Role"><NativeSelect value={f.role_key} onChange={(e) => setF({ ...f, role_key: e.target.value as Role })}>{roleOptions(isOwner).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</NativeSelect></Field>
              <Field label="Branch scope"><NativeSelect value={f.branch_id} onChange={(e) => setF({ ...f, branch_id: e.target.value })}><option value="">All branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect></Field>
            </div>
            <Field label="Temporary password" error={fieldErrors.password} hint="Share it securely; they can change it later." required><Input type="text" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="off" /></Field>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" form="member-form" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Add member</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function MemberRow({ member, branches, isOwner }: { member: { id: string; user_id: string; role_key: Role; branch_id: string | null; status: "active" | "suspended"; name: string }; branches: { id: string; name: string }[]; isOwner: boolean }) {
  const [open, setOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const canReset = isOwner || member.role_key !== "business_owner";
  const [f, setF] = useState({ role_key: member.role_key, branch_id: member.branch_id ?? "", status: member.status });
  const upd = useAction(updateMember, { onSuccess: () => setOpen(false) });
  const rem = useAction(removeMember, { onSuccess: () => setOpen(false) });
  return (
    <>
      <Button variant="ghost" size="icon-sm" onClick={() => setOpen(true)} aria-label={`Edit ${member.name}`}><Pencil /></Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit {member.name}</DialogTitle></DialogHeader>
          <div className="grid gap-4">
            <Field label="Role"><NativeSelect value={f.role_key} onChange={(e) => setF({ ...f, role_key: e.target.value as Role })}>{roleOptions(isOwner || member.role_key === "business_owner").map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</NativeSelect></Field>
            <Field label="Branch scope"><NativeSelect value={f.branch_id} onChange={(e) => setF({ ...f, branch_id: e.target.value })}><option value="">All branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect></Field>
            <Field label="Status"><NativeSelect value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as "active" })}><option value="active">Active</option><option value="suspended">Suspended</option></NativeSelect></Field>
          </div>
          {canReset && (
            <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
              <span className="text-muted-foreground">Forgot their password?</span>
              <Button size="sm" variant="outline" onClick={() => { setOpen(false); setResetOpen(true); }}><KeyRound /> Reset password</Button>
            </div>
          )}
          <DialogFooter className="sm:justify-between">
            <Button variant="destructive" disabled={rem.pending} onClick={() => { if (confirm(`Remove ${member.name} from this business?`)) rem.run(member.id); }}>Remove</Button>
            <Button disabled={upd.pending} onClick={() => upd.run({ id: member.id, role_key: f.role_key, branch_id: f.branch_id || null, status: f.status })}>{upd.pending && <Loader2 className="animate-spin" />} Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {canReset && <ResetPasswordDialog userId={member.user_id} name={member.name} open={resetOpen} onOpenChange={setResetOpen} />}
    </>
  );
}
