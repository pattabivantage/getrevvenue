export type ActionResult<T = unknown> = { ok: true; data?: T; message?: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Turns database/RPC errors into messages a user can act on. */
export function friendlyError(e: { message?: string; code?: string } | null | undefined): string {
  const msg = e?.message ?? "Something went wrong";
  if (e?.code === "23505" || /duplicate key/.test(msg)) {
    if (/mobile/.test(msg)) return "A customer with this mobile number already exists.";
    if (/name/.test(msg)) return "That name is already in use.";
    return "This record already exists.";
  }
  if (e?.code === "PGRST116") return "You do not have permission to change this record, or it no longer exists.";
  if (e?.code === "42501" || /row-level security/.test(msg)) return "You do not have permission to do that.";
  if (/violates check constraint "customers_mobile_check"/.test(msg)) return "Enter a valid mobile number.";
  if (/violates check constraint/.test(msg)) return "Some values are out of the allowed range.";
  if (/violates foreign key/.test(msg)) return "This record is linked to others and cannot be changed that way.";
  return msg;
}

export function zodErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const fieldErrors: Record<string, string> = {};
  for (const i of issues) fieldErrors[String(i.path[0] ?? "form")] ??= i.message;
  return { ok: false as const, error: Object.values(fieldErrors)[0] ?? "Please check the form", fieldErrors };
}
