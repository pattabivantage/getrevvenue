import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { getContext } from "@/lib/context";
import { BRAND } from "@/lib/brand";
import { AdminLoginForm } from "./admin-login-form";

export const metadata = { title: "Platform admin sign in" };

/** Separate sign-in for the platform (SaaS) admin: username and password, not a mobile number. */
export default async function AdminLoginPage() {
  const ctx = await getContext();
  if (ctx?.user.is_super_admin) redirect("/admin");
  return (
    <div className="flex min-h-screen items-center justify-center bg-sidebar p-6">
      <div className="w-full max-w-sm rounded-xl border bg-card p-8 shadow-lg">
        <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <ShieldCheck className="size-5 text-amber-500" /> {BRAND.name} Platform Admin
        </div>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Sign in</h1>
        <p className="mt-1 text-sm text-muted-foreground">For the platform administrator only. Venue staff sign in at <a href="/login" className="text-primary hover:underline">/login</a>.</p>
        {ctx && <p className="mt-3 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">You&apos;re signed in to the venue app. Signing in here will sign you out of it.</p>}
        <AdminLoginForm />
        <p className="mt-4 text-xs text-muted-foreground">Forgot the admin password? Set a new one from the project folder: <code className="rounded bg-muted px-1">node scripts/set-password.mjs admin@admin.getrevvenue.invalid</code></p>
      </div>
    </div>
  );
}
