"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/action-result";

/** Runs a server action with pending state, toasts and a refresh of server data. */
export function useAction<A extends unknown[], T>(action: (...args: A) => Promise<ActionResult<T>>, opts?: {
  success?: string | ((data: T | undefined) => string | undefined);
  onSuccess?: (data: T | undefined) => void;
  refresh?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  function run(...args: A) {
    setError(null);
    setFieldErrors({});
    start(async () => {
      try {
        const res = await action(...args);
        if (!res.ok) {
          setError(res.error);
          setFieldErrors(res.fieldErrors ?? {});
          toast.error(res.error);
          return;
        }
        const msg = typeof opts?.success === "function" ? opts.success(res.data) : opts?.success ?? res.message;
        if (msg) toast.success(msg);
        opts?.onSuccess?.(res.data);
        if (opts?.refresh !== false) router.refresh();
      } catch (e) {
        const m = e instanceof Error ? e.message : "Request failed";
        setError(m);
        toast.error(m);
      }
    });
  }
  return { run, pending, error, fieldErrors };
}

/** POSTs JSON to an AI route with loading/error handling. */
export function useAI<T>() {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function call(path: string, body: unknown): Promise<T | null> {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({ error: "Invalid response from server" }));
      if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
      setData(json as T);
      return json as T;
    } catch (e) {
      const m = e instanceof Error ? e.message : "AI request failed";
      setError(m);
      toast.error(m);
      return null;
    } finally {
      setLoading(false);
    }
  }
  return { call, loading, data, error, setData };
}
