import { z } from "zod";

/**
 * Accounts sign in with a mobile number. Supabase Auth's password login needs an email
 * (phone+password requires an SMS provider), so accounts created by mobile get an internal
 * placeholder address on this domain. It is never shown to or typed by anyone.
 */
export const PHONE_LOGIN_DOMAIN = "mobile.getrevvenue.invalid";

/**
 * The platform admin signs in at /admin/login with a username instead of a mobile number.
 * The username maps to an internal address on this domain (e.g. "admin" → admin@admin.getrevvenue.invalid).
 */
export const ADMIN_LOGIN_DOMAIN = "admin.getrevvenue.invalid";
export const adminEmailFor = (username: string) => `${username.trim().toLowerCase()}@${ADMIN_LOGIN_DOMAIN}`;

/**
 * Normalises a mobile number to E.164 (e.g. "+919840011111").
 * A bare 10-digit number (or one with a leading 0) is taken as Indian (+91).
 * Returns null when the input cannot be a valid number.
 */
export function normalizePhone(input: string): string | null {
  const raw = input.trim();
  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) {
    // already international
  } else if (raw.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = "91" + digits.slice(1);
  } else if (digits.length === 10) {
    digits = "91" + digits;
  }
  if (digits.length < 8 || digits.length > 15 || digits.startsWith("0")) return null;
  if (digits.startsWith("91") && !/^91[6-9]\d{9}$/.test(digits)) return null;
  return "+" + digits;
}

export const isPlaceholderEmail = (email: string | null | undefined) => !!email && email.endsWith("@" + PHONE_LOGIN_DOMAIN);

export const placeholderEmailFor = (phone: string) => `${phone.replace(/\D/g, "")}@${PHONE_LOGIN_DOMAIN}`;

/** Pretty-prints an E.164 number for display: "+91 98400 11111". */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const m = /^\+91(\d{5})(\d{5})$/.exec(phone);
  return m ? `+91 ${m[1]} ${m[2]}` : phone;
}

/** What to show for a user under their name: the mobile, else a real email. */
export const userContact = (u: { phone?: string | null; email?: string | null }) =>
  u.phone ? formatPhone(u.phone) : isPlaceholderEmail(u.email) ? "" : (u.email ?? "");

export const phoneField = z.string().transform((v, ctx) => {
  const p = normalizePhone(v);
  if (!p) { ctx.addIssue({ code: "custom", message: "Enter a valid mobile number" }); return z.NEVER; }
  return p;
});
