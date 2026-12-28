"use client";
import { useEffect } from "react";
import { toast } from "sonner";
export function DeniedToast() {
  useEffect(() => { toast.error("Your role does not have access to that page."); }, []);
  return null;
}
