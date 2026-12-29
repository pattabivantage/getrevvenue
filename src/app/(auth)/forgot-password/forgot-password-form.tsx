"use client";
import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/app/ui-bits";
import { requestPasswordReset } from "@/lib/actions/password";
import { useAction } from "@/hooks/use-action";

export function ForgotPasswordForm() {
  const [phone, setPhone] = useState("");
  const [sent, setSent] = useState(false);
  const { run, pending, fieldErrors } = useAction(requestPasswordReset, { refresh: false, success: () => undefined, onSuccess: () => setSent(true) });

  if (sent) {
    return (
      <div>
        <CheckCircle2 className="size-10 text-emerald-600" />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Request sent</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          If {phone} has a login, your business owner or admin can now see your request. They&apos;ll set a temporary
          password and give it to you. Sign in with it, then change it from your profile menu.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">To be quicker, call your business owner and tell them you&apos;ve asked.</p>
        <Link href="/login" className="mt-6 inline-block text-sm text-primary hover:underline">Back to sign in</Link>
      </div>
    );
  }
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Forgot password</h1>
      <p className="mt-1 text-sm text-muted-foreground">Enter your mobile number. Your business owner or admin will be asked to reset your password.</p>
      <form className="mt-6 grid gap-4" onSubmit={(e) => { e.preventDefault(); run({ phone }); }}>
        <Field label="Mobile number" error={fieldErrors.phone}>
          <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="98xxx xxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} required />
        </Field>
        <Button type="submit" size="lg" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Request reset</Button>
      </form>
      <Link href="/login" className="mt-4 inline-block text-sm text-primary hover:underline">Back to sign in</Link>
    </div>
  );
}
