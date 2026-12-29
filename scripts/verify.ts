/**
 * Security and integrity checks against the seeded local database.
 *   npm run verify
 */
import { config } from "dotenv";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { addDays, format } from "date-fns";

config({ path: ".env.local" });
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const PASSWORD = "Demo@12345";

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) failures++;
}
async function signIn(email: string): Promise<SupabaseClient> {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`${email}: ${error.message}`);
  return c;
}

async function main() {
  const anon = createClient(URL, ANON, { auth: { persistSession: false } });
  const owner = await signIn("owner@royalorchid.test");
  const sales = await signIn("sales@royalorchid.test");
  const sales2 = await signIn("salesmanager@royalorchid.test");
  const staff = await signIn("staff@royalorchid.test");
  const accounts = await signIn("accounts@royalorchid.test");
  const other = await signIn("owner@sapphire.test");

  const { data: tenantsA } = await owner.from("tenants").select("id, name");
  const tA = tenantsA!.find((t) => t.name.startsWith("Royal"))!.id;
  const { data: tenantsB } = await other.from("tenants").select("id, name");
  const tB = tenantsB![0].id;

  // ---- tenant isolation
  check("owner sees only their own tenant", tenantsA!.length === 1);
  check("other tenant sees only their own tenant", tenantsB!.length === 1 && tenantsB![0].id !== tA);
  const { data: leak } = await other.from("customers").select("id").eq("tenant_id", tA);
  check("other tenant cannot read Royal Orchid customers", (leak ?? []).length === 0);
  const forged = await other.from("customers").insert({ tenant_id: tA, full_name: "Forged Row", mobile: "+91 9000000000", address: "x" });
  check("other tenant cannot insert with a forged tenant_id", !!forged.error, forged.error?.message);
  const { data: anonRows } = await anon.from("customers").select("id");
  check("anonymous users read nothing", (anonRows ?? []).length === 0);
  const dash = await other.rpc("dashboard_metrics", { p_tenant: tA });
  check("other tenant cannot read Royal Orchid dashboard", !!dash.error, dash.error?.message);
  const avail = await other.rpc("check_hall_availability", { p_tenant: tA, p_date: format(addDays(new Date(), 30), "yyyy-MM-dd"), p_slot: "full_day" });
  check("other tenant cannot check Royal Orchid availability", !!avail.error);
  const plat = await owner.rpc("platform_overview");
  check("business owner cannot call platform overview", !!plat.error);
  const superA = await signIn("superadmin@getrevvenue.test");
  const plat2 = await superA.rpc("platform_overview");
  check("super admin can call platform overview", !plat2.error && (plat2.data as { tenants: number }).tenants >= 2);

  // ---- role enforcement
  const staffIns = await staff.from("customers").insert({ tenant_id: tA, full_name: "Staff Attempt", mobile: "+91 9111111111", address: "x" });
  check("staff (read-only) cannot create customers", !!staffIns.error);
  const { data: staffRead } = await staff.from("customers").select("id").limit(1);
  check("staff can read customers", (staffRead ?? []).length === 1);
  const salesHall = await sales.from("halls").update({ price_full_day: 1 }).eq("tenant_id", tA).select("id");
  check("sales executive cannot change hall pricing", (salesHall.data ?? []).length === 0);
  const selfPromote = await sales.from("tenant_memberships").update({ role_key: "business_admin" }).eq("tenant_id", tA).select("id");
  check("sales executive cannot change roles", (selfPromote.data ?? []).length === 0);
  const directBooking = await sales.from("bookings").insert({ tenant_id: tA, booking_number: "X", customer_id: "00000000-0000-0000-0000-000000000000", branch_id: "00000000-0000-0000-0000-000000000000", event_date: "2030-01-01", slot: "full_day", currency: "INR" });
  check("bookings cannot be inserted directly (RPC only)", !!directBooking.error);

  // ---- double booking
  const { data: hall } = await sales.from("halls").select("id, name").eq("tenant_id", tA).eq("name", "Emerald Banquet").single();
  const { data: cust } = await sales.from("customers").select("id").eq("tenant_id", tA).limit(2);
  const date = format(addDays(new Date(), 200), "yyyy-MM-dd");
  const attempt = (c: SupabaseClient, customer: string, slot: string) =>
    c.rpc("confirm_booking", { p_tenant: tA, p: { customer_id: customer, hall_ids: [hall!.id], event_date: date, slot } });
  const [r1, r2] = await Promise.all([attempt(sales, cust![0].id, "evening"), attempt(sales2, cust![1].id, "evening")]);
  const okCount = [r1, r2].filter((r) => !r.error).length;
  check("two concurrent bookings of the same hall/slot: exactly one succeeds", okCount === 1,
    [r1, r2].map((r) => r.error?.message ?? "ok").join(" | "));
  const full = await attempt(sales, cust![1].id, "full_day");
  check("full-day booking blocked by an existing evening booking", !!full.error, full.error?.message);
  const morning = await attempt(sales, cust![1].id, "morning");
  check("morning slot on the same day is still bookable", !morning.error, morning.error?.message);
  const past = await sales.rpc("confirm_booking", { p_tenant: tA, p: { customer_id: cust![0].id, hall_ids: [hall!.id], event_date: "2020-01-01", slot: "full_day" } });
  check("booking in the past is rejected", !!past.error);

  const { data: av } = await sales.rpc("check_hall_availability", { p_tenant: tA, p_date: date, p_slot: "full_day" });
  const row = (av as { hall_id: string; available: boolean }[]).find((a) => a.hall_id === hall!.id);
  check("availability check reports the hall as unavailable", row?.available === false);

  // ---- payments
  const inv = (r1.data ?? r2.data) as { invoice_id: string };
  const { data: invRow } = await accounts.from("invoices").select("total, amount_paid").eq("id", inv.invoice_id).single();
  const over = await accounts.rpc("record_payment", { p_tenant: tA, p_invoice: inv.invoice_id, p_amount: Number(invRow!.total) + 1, p_method: "cash" });
  check("overpayment is rejected", !!over.error, over.error?.message);
  const staffPay = await staff.rpc("record_payment", { p_tenant: tA, p_invoice: inv.invoice_id, p_amount: 100, p_method: "cash" });
  check("staff cannot record payments", !!staffPay.error);
  const pay = await accounts.rpc("record_payment", { p_tenant: tA, p_invoice: inv.invoice_id, p_amount: Number(invRow!.total), p_method: "upi", p_reference: "VERIFY" });
  const { data: after } = await accounts.from("invoices").select("status, amount_paid, total").eq("id", inv.invoice_id).single();
  check("full payment marks invoice paid", !pay.error && after!.status === "paid", `${after?.status}`);

  // ---- tax configuration
  const { data: invB } = await other.from("invoices").select("tax_label, tax_breakdown, subtotal, tax_amount, total, currency").limit(1).single();
  check("tenant B invoices use VAT 5% in AED", invB!.tax_label === "VAT" && invB!.currency === "AED" &&
    Math.abs(Number(invB!.tax_amount) - Number(invB!.subtotal) * 0.05) < 0.01);

  // ---- dashboard
  const m = await owner.rpc("dashboard_metrics", { p_tenant: tA });
  check("dashboard metrics load for a member", !m.error && Number((m.data as { revenue_month: number }).revenue_month) >= 0, m.error?.message);

  // ---- combined halls (Crystal Ballroom + Emerald Banquet sold as one hall)
  const date2 = format(addDays(new Date(), 201), "yyyy-MM-dd");
  const { data: parts } = await owner.from("halls").select("id, name").eq("tenant_id", tA).in("name", ["Crystal Ballroom", "Emerald Banquet"]);
  const crystal = parts!.find((h) => h.name === "Crystal Ballroom")!;
  const comboPayload = (active: boolean, id?: string) => ({ id, name: "Verify Combined Hall", component_ids: parts!.map((h) => h.id),
    capacity_seated: 900, capacity_floating: 1400, price_full_day: 300000, price_half_day: 180000, is_active: active });
  const salesCombo = await sales.rpc("save_combined_hall", { p_tenant: tA, p: comboPayload(true) });
  check("sales executive cannot create a combined hall", !!salesCombo.error);
  const { data: existing } = await owner.from("halls").select("id").eq("tenant_id", tA).eq("name", "Verify Combined Hall").maybeSingle();
  const combo = await owner.rpc("save_combined_hall", { p_tenant: tA, p: comboPayload(true, existing?.id) });
  check("owner can create a combined hall", !combo.error, combo.error?.message);
  const comboId = combo.data as string;
  const partIns = await sales.from("hall_components").insert({ tenant_id: tA, combined_hall_id: comboId, component_hall_id: crystal.id });
  check("hall combinations cannot be written directly", !!partIns.error);
  const book = (c: SupabaseClient, customer: string, hallId: string, slot: string) =>
    c.rpc("confirm_booking", { p_tenant: tA, p: { customer_id: customer, hall_ids: [hallId], event_date: date2, slot } });
  const [c1, c2] = await Promise.all([book(sales, cust![0].id, comboId, "full_day"), book(sales2, cust![1].id, crystal.id, "morning")]);
  check("combined hall vs one of its halls booked concurrently: exactly one succeeds", [c1, c2].filter((r) => !r.error).length === 1,
    [c1, c2].map((r) => r.error?.message ?? "ok").join(" | "));
  const { data: av2 } = await sales.rpc("check_hall_availability", { p_tenant: tA, p_date: date2, p_slot: "morning" });
  const rows2 = av2 as { hall_id: string; available: boolean }[];
  check("combined hall and its halls all show unavailable after either booking",
    rows2.filter((r) => r.hall_id === comboId || r.hall_id === crystal.id).every((r) => !r.available));
  if (!c1.error) {
    const { data: bh } = await sales.from("booking_halls").select("hall_id, sold_as_hall_id").eq("booking_id", (c1.data as { booking_id: string }).booking_id);
    check("a combined booking reserves each physical hall", (bh ?? []).length === 2 && bh!.every((r) => r.sold_as_hall_id === comboId));
  }
  const both = await sales.rpc("confirm_booking", { p_tenant: tA, p: { customer_id: cust![0].id, hall_ids: [comboId, crystal.id], event_date: date2, slot: "evening" } });
  check("a combined hall and one of its own halls cannot be booked together", !!both.error && /already included/.test(both.error.message), both.error?.message);
  await owner.rpc("save_combined_hall", { p_tenant: tA, p: comboPayload(false, comboId) });

  // cleanup the bookings created here so the check can be re-run
  const { data: mine } = await owner.from("bookings").select("id").eq("tenant_id", tA).in("event_date", [date, date2]);
  for (const b of mine ?? []) await owner.rpc("cancel_booking", { p_tenant: tA, p_booking: b.id, p_reason: "verify script cleanup" });

  console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
