"use client";
import { useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/app/ui-bits";
import { signIn } from "@/lib/actions/auth";
import { useAction } from "@/hooks/use-action";
import { BRAND } from "@/lib/brand";

const DEMO = [
  ["+91 98400 11111", "Owner"], ["+91 98400 55555", "Sales exec"], ["+91 98400 66666", "Accountant"],
  ["+91 98400 77777", "Staff"], ["+971 50 123 4567", "Other tenant"], ["+91 98400 00000", "Super admin"],
];

export function LoginForm({ next }: { next: string }) {
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const { run, pending, fieldErrors } = useAction(signIn, { refresh: false, onSuccess: () => { window.location.href = next; } });

  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
      <p className="mt-1 text-sm text-muted-foreground">Welcome back. Sign in to manage your venues.</p>
      <form className="mt-6 grid gap-4" onSubmit={(e) => { e.preventDefault(); run({ phone, password }); }}>
        <Field label="Mobile number" error={fieldErrors.phone}>
          <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="98xxx xxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} required />
        </Field>
        <Field label="Password" error={fieldErrors.password}>
          <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        <Link href="/forgot-password" className="-mt-2 justify-self-end text-xs text-primary hover:underline">Forgot password?</Link>
        <Button type="submit" size="lg" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Sign in</Button>
      </form>
      <p className="mt-4 text-sm text-muted-foreground">No login yet? Your business owner or {BRAND.name} support can create one for you.</p>
      {process.env.NODE_ENV !== "production" && (
        <div className="mt-8 rounded-lg border bg-muted/40 p-3">
          <div className="text-xs font-medium">Demo accounts (password Demo@12345)</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {DEMO.map(([p, label]) => (
              <button key={p} type="button" onClick={() => { setPhone(p); setPassword("Demo@12345"); }}
                className="rounded-md border bg-card px-2 py-1 text-xs hover:border-primary hover:text-primary">{label}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
