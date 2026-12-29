"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/app/ui-bits";
import { adminSignIn } from "@/lib/actions/auth";
import { useAction } from "@/hooks/use-action";

export function AdminLoginForm() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const { run, pending, fieldErrors } = useAction(adminSignIn, { refresh: false, onSuccess: () => { window.location.href = "/admin"; } });
  return (
    <form className="mt-6 grid gap-4" onSubmit={(e) => { e.preventDefault(); run({ username, password }); }}>
      <Field label="Username" error={fieldErrors.username}>
        <Input autoComplete="username" autoCapitalize="none" value={username} onChange={(e) => setUsername(e.target.value)} required />
      </Field>
      <Field label="Password" error={fieldErrors.password}>
        <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </Field>
      <Button type="submit" size="lg" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Sign in</Button>
    </form>
  );
}
