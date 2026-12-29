import "server-only";
import { NextResponse } from "next/server";
import { DEMO_NO_AI, getContext, type TenantContext } from "@/lib/context";
import { can, type Capability } from "@/lib/permissions";
import { toAIError } from "./client";

/** Wraps an AI route: requires a signed-in tenant member with the capability, maps errors to JSON. */
export function aiRoute(cap: Capability | null, handler: (ctx: TenantContext, body: Record<string, unknown>) => Promise<unknown>) {
  return async (req: Request) => {
    const ctx = await getContext();
    if (!ctx) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    if (!ctx.tenant || !ctx.role) return NextResponse.json({ error: "No active business" }, { status: 403 });
    if (ctx.tenant.is_demo) return NextResponse.json({ error: DEMO_NO_AI }, { status: 403 });
    if (cap && !can(ctx.role, cap)) return NextResponse.json({ error: "Your role cannot use this AI feature" }, { status: 403 });
    let body: Record<string, unknown> = {};
    try { body = await req.json(); } catch { /* empty body */ }
    try {
      return NextResponse.json(await handler(ctx as TenantContext, body));
    } catch (e) {
      const err = toAIError(e);
      console.error("[ai]", err.message);
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
  };
}
