"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, NativeSelect } from "@/components/app/ui-bits";
import { LinkButton } from "@/components/app/link-button";
import { useAction } from "@/hooks/use-action";
import { submitDemoRequest } from "@/lib/actions/demo";
import { PLANS } from "@/lib/marketing";

const EMPTY = { full_name: "", business_name: "", phone: "", email: "", city: "", venues: "" as "" | "1" | "2-3" | "4-10" | "10+", message: "", website: "" };

export function DemoForm() {
  const planId = useSearchParams().get("plan");
  const plan = PLANS.find((p) => p.id === planId);
  const [f, setF] = useState(EMPTY);
  const [done, setDone] = useState(false);
  const { run, pending, fieldErrors } = useAction(submitDemoRequest, { refresh: false, onSuccess: () => setDone(true) });
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  if (done) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border bg-card p-10 text-center shadow-xl shadow-primary/5">
        <CheckCircle2 className="size-12 text-success" />
        <h2 className="mt-5 text-2xl font-semibold">Thank you, {f.full_name.split(" ")[0]}</h2>
        <p className="mt-3 max-w-sm text-muted-foreground">We have your request and will call you on {f.phone} to set up your demo.</p>
        <LinkButton href="/features" variant="outline" className="mt-8">Explore the features meanwhile</LinkButton>
      </div>
    );
  }

  return (
    <form className="rounded-3xl border bg-card p-7 shadow-xl shadow-primary/5 sm:p-9" noValidate
      onSubmit={(e) => { e.preventDefault(); run({ ...f, source: plan ? `pricing:${plan.id}` : "demo" }); }}>
      <h2 className="text-xl font-semibold">Request a demo</h2>
      {plan && <p className="mt-1 text-sm text-muted-foreground">Interested in: <span className="font-medium text-foreground">{plan.name}</span></p>}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Field label="Your name" required error={fieldErrors.full_name}><Input value={f.full_name} onChange={set("full_name")} autoComplete="name" /></Field>
        <Field label="Venue or business name" required error={fieldErrors.business_name}><Input value={f.business_name} onChange={set("business_name")} autoComplete="organization" /></Field>
        <Field label="Mobile number" required error={fieldErrors.phone}><Input value={f.phone} onChange={set("phone")} type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" /></Field>
        <Field label="Email" error={fieldErrors.email}><Input value={f.email} onChange={set("email")} type="email" autoComplete="email" /></Field>
        <Field label="City" error={fieldErrors.city}><Input value={f.city} onChange={set("city")} autoComplete="address-level2" /></Field>
        <Field label="Number of venues" error={fieldErrors.venues}>
          <NativeSelect value={f.venues} onChange={set("venues")}>
            <option value="">Choose…</option><option value="1">1</option><option value="2-3">2–3</option><option value="4-10">4–10</option><option value="10+">More than 10</option>
          </NativeSelect>
        </Field>
        <Field label="Anything we should know?" className="sm:col-span-2" error={fieldErrors.message}>
          <Textarea value={f.message} onChange={set("message")} rows={4} placeholder="How many halls, how you manage bookings today, a good time to call…" />
        </Field>
        {/* Honeypot for bots: hidden from people and screen readers. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
          <label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set("website")} /></label>
        </div>
      </div>
      <Button type="submit" size="lg" className="mt-6 h-11 w-full" disabled={pending}>{pending ? "Sending…" : "Request my demo"}</Button>
      <p className="mt-3 text-center text-xs text-muted-foreground">We use these details only to contact you about your demo.</p>
    </form>
  );
}
