import { NextResponse } from "next/server";
import { DEMO_NO_AI, getContext } from "@/lib/context";
import { can } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/server";
import { toAIError } from "@/lib/ai/client";
import { readBookingOrder } from "@/lib/ai/booking-photo";

export const maxDuration = 120;

const TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
const MAX_BYTES = 4 * 1024 * 1024;

/**
 * Photo of a paper booking order: stores it privately under the business's folder, then asks Claude
 * to read it. The photo is kept even if reading fails, so it can still be attached to the booking.
 */
export async function POST(req: Request) {
  const ctx = await getContext();
  if (!ctx) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!ctx.tenant || !ctx.role) return NextResponse.json({ error: "No active business" }, { status: 403 });
  if (!can(ctx.role, "sales")) return NextResponse.json({ error: "Your role cannot create bookings" }, { status: 403 });
  if (ctx.tenant.is_demo) return NextResponse.json({ error: DEMO_NO_AI }, { status: 403 });

  let file: File | null = null;
  try { file = (await req.formData()).get("photo") as File | null; } catch { /* not form data */ }
  if (!file || typeof file === "string") return NextResponse.json({ error: "Choose a photo" }, { status: 400 });
  const ext = TYPES[file.type as keyof typeof TYPES];
  if (!ext) return NextResponse.json({ error: "Use a JPEG, PNG or WebP photo" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "The photo is too large (4 MB at most)" }, { status: 400 });
  const bytes = Buffer.from(await file.arrayBuffer());

  const admin = createAdminClient();
  const month = new Date().toISOString().slice(0, 7);
  const path = `${ctx.tenant.id}/${month}/${crypto.randomUUID()}.${ext}`;
  const { error: upError } = await admin.storage.from("booking-photos").upload(path, bytes, { contentType: file.type, upsert: false });
  if (upError) return NextResponse.json({ error: `Could not save the photo: ${upError.message}` }, { status: 500 });
  const { data: signed } = await admin.storage.from("booking-photos").createSignedUrl(path, 60 * 60);

  const { data: halls } = await ctx.supabase.from("halls")
    .select("id, name, venue:venues(name), branch:branches(name)").eq("tenant_id", ctx.tenant.id).eq("is_active", true).order("name");
  const hallRefs = ((halls ?? []) as unknown as { id: string; name: string; venue: { name: string } | null; branch: { name: string } | null }[])
    .map((h) => ({ id: h.id, name: h.name, venue: h.venue?.name ?? "", branch: h.branch?.name ?? "" }));

  try {
    const fields = await readBookingOrder(ctx as Parameters<typeof readBookingOrder>[0], { data: bytes.toString("base64"), mediaType: file.type as keyof typeof TYPES }, hallRefs);
    return NextResponse.json({ photo_path: path, photo_url: signed?.signedUrl ?? null, fields });
  } catch (e) {
    const err = toAIError(e);
    console.error("[ai] booking photo", err.message);
    return NextResponse.json({ photo_path: path, photo_url: signed?.signedUrl ?? null, fields: null, error: err.message });
  }
}
