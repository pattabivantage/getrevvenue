"use client";
import { useAIEnabled } from "@/components/app/ai-enabled";
import { useRef, useState } from "react";
import { Camera, ImageUp, Loader2, ScanText, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export type OrderFields = {
  customer_name: string | null; mobile: string | null; alt_mobile: string | null; address: string | null;
  event_type: string | null; event_date: string | null; start_time: string | null; end_time: string | null;
  hall_ids: string[]; halls_as_written: string[]; guest_count: number | null; food_service: "buffet" | "dine" | null;
  referred_by: string | null; ac_charge: number | null; eb_charge: number | null; discount: number | null;
  advance_paid: number | null; total_written: number | null; other_notes: string | null; unclear: string[];
};
export type OrderPhoto = { path: string; url: string | null };

/** Shrinks a camera photo so it uploads quickly and stays within the AI image limits. */
async function shrink(file: File, maxSide = 2000): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.85));
}

/** "Fill from paper order": take or upload a photo; Claude reads it and the form is filled for checking. */
/** Hidden when AI is off for this business (demo). */
export function OrderPhotoPicker(props: Parameters<typeof OrderPhotoPickerInner>[0]) {
  return useAIEnabled() ? <OrderPhotoPickerInner {...props} /> : null;
}

function OrderPhotoPickerInner({ photo, onRead, onRemove }: {
  photo: OrderPhoto | null;
  onRead: (photo: OrderPhoto, fields: OrderFields | null) => void;
  onRemove: () => void;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function send(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Choose a photo (JPEG, PNG or WebP)");
    setBusy(true);
    try {
      const form = new FormData();
      form.append("photo", await shrink(file), "order.jpg");
      const res = await fetch("/api/ai/booking-photo", { method: "POST", body: form });
      const body = await res.json().catch(() => ({ error: "Unexpected response" }));
      if (!res.ok) { toast.error(body.error ?? "Could not read the photo"); return; }
      onRead({ path: body.photo_path, url: body.photo_url }, body.fields);
      if (body.fields) toast.success("Order read. Check every field before confirming.");
      else toast.error(`Photo saved, but it couldn't be read: ${body.error ?? "unknown error"}. Fill the form by hand.`);
    } catch {
      toast.error("Could not upload the photo. Check your connection.");
    } finally {
      setBusy(false);
      if (cameraRef.current) cameraRef.current.value = "";
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-primary/40 bg-primary/5 p-4">
      <ScanText className="size-6 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">Booking from a paper order?</div>
        <div className="text-xs text-muted-foreground">Take or upload a photo. The form is filled in from it for you to check, and the photo is kept with the booking.</div>
      </div>
      {photo && (
        <div className="flex items-center gap-2">
          {photo.url && (
            <a href={photo.url} target="_blank" rel="noreferrer" title="Open photo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.url} alt="Order photo" className="size-12 rounded-md border object-cover" />
            </a>
          )}
          <Button type="button" variant="ghost" size="icon-sm" onClick={onRemove} aria-label="Remove photo"><X /></Button>
        </div>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => cameraRef.current?.click()}>
          {busy ? <Loader2 className="animate-spin" /> : <Camera />} {busy ? "Reading… (up to a minute)" : "Take photo"}
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => fileRef.current?.click()}><ImageUp /> Upload image</Button>
      </div>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => send(e.target.files?.[0])} />
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => send(e.target.files?.[0])} />
    </div>
  );
}
