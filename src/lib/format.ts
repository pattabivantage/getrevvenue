export type Locale = { locale: string; currency: string; timezone: string };

export function money(amount: number | string | null | undefined, l: Pick<Locale, "locale" | "currency">, opts?: { compact?: boolean }) {
  const n = Number(amount ?? 0);
  try {
    return new Intl.NumberFormat(l.locale, {
      style: "currency", currency: l.currency,
      notation: opts?.compact ? "compact" : "standard",
      maximumFractionDigits: opts?.compact ? 1 : 2, minimumFractionDigits: opts?.compact ? 0 : n % 1 ? 2 : 0,
    }).format(n);
  } catch {
    return `${l.currency} ${n.toLocaleString()}`;
  }
}

/** A calendar date (yyyy-mm-dd) shown in the tenant's locale. No timezone shift. */
export function dateOnly(value: string | null | undefined, l: Pick<Locale, "locale">, style: "medium" | "long" | "short" = "medium") {
  if (!value) return "—";
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat(l.locale, { dateStyle: style, timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** A timestamp shown in the tenant's timezone. */
export function dateTime(value: string | null | undefined, l: Pick<Locale, "locale" | "timezone">) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(l.locale, { dateStyle: "medium", timeStyle: "short", timeZone: l.timezone }).format(new Date(value));
}

export function todayIn(timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date()); // yyyy-mm-dd
}

export const SLOT_LABEL: Record<string, string> = { morning: "Morning", evening: "Evening", full_day: "Full day", custom: "Custom hours" };

/** Minutes from midnight → "HH:MM" (1440 → "24:00"). */
export function minToTime(m: number) {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
export function timeRange(start: number, end: number) {
  return `${minToTime(start)}–${minToTime(end)}`;
}
export function hoursLabel(minutes: number) {
  const h = Number((minutes / 60).toFixed(2));
  return `${h} hr${h === 1 ? "" : "s"}`;
}
/** "Evening · 16:00–24:00" or "4 hrs · 10:00–14:00". Falls back to the slot name for old rows without times. */
export function whenLabel(b: { slot?: string | null; slot_label?: string | null; start_min?: number | null; end_min?: number | null }) {
  if (b.start_min == null || b.end_min == null) return SLOT_LABEL[b.slot ?? ""] ?? "";
  const name = b.slot_label ?? (b.slot && b.slot !== "custom" ? SLOT_LABEL[b.slot] : hoursLabel(b.end_min - b.start_min));
  return `${name} · ${timeRange(b.start_min, b.end_min)}`;
}

export function titleCase(s: string | null | undefined) {
  return (s ?? "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function initials(name: string | null | undefined) {
  return (name ?? "?").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}

/** Current wall-clock time in a timezone, as yyyy-MM-ddTHH:mm (for datetime-local inputs). */
export function nowLocalInput(timezone: string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: timezone, dateStyle: "short", timeStyle: "short" }).format(new Date()).replace(" ", "T");
}

/** Converts a wall-clock time (yyyy-MM-ddTHH:mm) in `timezone` to a UTC ISO string. */
export function zonedLocalToUtc(local: string, timezone: string) {
  const [d, t = "00:00"] = local.split("T");
  const [y, mo, da] = d.split("-").map(Number);
  const [h, mi] = t.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, da, h, mi);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: timezone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
  const asZoned = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  return new Date(guess - (asZoned - guess)).toISOString();
}
