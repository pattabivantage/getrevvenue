"use client";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-xl border bg-card p-8 text-center">
      <div className="mx-auto grid size-11 place-items-center rounded-full bg-rose-50 text-rose-600"><AlertTriangle className="size-5" /></div>
      <h2 className="mt-4 font-semibold">Something went wrong</h2>
      <p className="mt-1 text-sm text-muted-foreground">{error.message || "An unexpected error occurred while loading this page."}</p>
      <Button className="mt-5" onClick={reset}>Try again</Button>
    </div>
  );
}
