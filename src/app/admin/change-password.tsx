"use client";
import { useState } from "react";
import { ChangePasswordDialog } from "@/components/app/password-dialogs";

export function AdminChangePassword() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-sm text-white/70 hover:text-white">Change password</button>
      <ChangePasswordDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
