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

  // ---- custom hours, buffer and hour-band pricing
  const date3 = format(addDays(new Date(), 202), "yyyy-MM-dd");
  const { data: lotus } = await owner.from("halls").select("id, price_half_day, price_full_day, price_bands").eq("tenant_id", tA).eq("name", "Lotus Mini Hall").single();
  const { data: tset } = await owner.from("tenants").select("booking_buffer_minutes, half_day_hours").eq("id", tA).single();
  const hours = (c: SupabaseClient, start: number, end: number, customer = cust![0].id) =>
    c.rpc("confirm_booking", { p_tenant: tA, p: { customer_id: customer, hall_ids: [lotus!.id], event_date: date3, start_min: start, end_min: end } });
  await owner.from("tenants").update({ booking_buffer_minutes: 0 }).eq("id", tA);
  const h1 = await hours(sales, 600, 840);
  check("custom hours 10:00–14:00 can be booked", !h1.error, h1.error?.message);
  const h2 = await hours(sales2, 780, 900, cust![1].id);
  check("an overlapping custom booking (13:00–15:00) is rejected", !!h2.error, h2.error?.message);
  const h3 = await hours(sales2, 840, 960, cust![1].id);
  check("a back-to-back booking (14:00–16:00) is allowed with no buffer", !h3.error, h3.error?.message);
  const legacyMorning = await sales.rpc("confirm_booking", { p_tenant: tA, p: { customer_id: cust![0].id, hall_ids: [lotus!.id], event_date: date3, slot: "morning" } });
  check("the named Morning slot is blocked by custom-hour bookings", !!legacyMorning.error, legacyMorning.error?.message);
  await owner.from("tenants").update({ booking_buffer_minutes: 60 }).eq("id", tA);
  const h4 = await hours(sales, 990, 1080);
  check("with a 60-minute buffer, 16:30 after a 16:00 finish is rejected", !!h4.error, h4.error?.message);
  const h5 = await hours(sales, 1020, 1140);
  check("with a 60-minute buffer, 17:00 after a 16:00 finish is allowed", !h5.error, h5.error?.message);
  await owner.from("tenants").update({ booking_buffer_minutes: tset!.booking_buffer_minutes }).eq("id", tA);
  const ladder = (minutes: number) => {
    const opts = [...(lotus!.price_bands as { hours: number; price: number }[]), { hours: Number(tset!.half_day_hours), price: Number(lotus!.price_half_day) }, { hours: 24, price: Number(lotus!.price_full_day) }]
      .filter((o) => o.price > 0 && o.hours * 60 >= minutes).map((o) => Number(o.price));
    return opts.length ? Math.min(...opts) : Number(lotus!.price_full_day);
  };
  const { data: av3 } = await sales.rpc("check_hall_availability_at", { p_tenant: tA, p_date: format(addDays(new Date(), 203), "yyyy-MM-dd"), p_start: 600, p_end: 840, p_basis: "hours" });
  const p4 = (av3 as { hall_id: string; price: number }[]).find((r) => r.hall_id === lotus!.id)?.price;
  check("a 4-hour booking is priced by the hour-band ladder", Number(p4) === ladder(240), `${p4} vs ${ladder(240)}`);
  const slotsBySales = await sales.rpc("save_time_slots", { p_tenant: tA, p: [{ name: "X", start_min: 0, end_min: 60, price_basis: "hours" }] });
  check("sales executive cannot change time slots", !!slotsBySales.error);

  // ---- optional tax
  const salesTax = await sales.from("tenants").update({ tax_enabled: false }).eq("id", tA).select("id");
  check("sales executive cannot switch tax off", (salesTax.data ?? []).length === 0);
  await owner.from("tenants").update({ tax_enabled: false }).eq("id", tA);
  const noTax = await hours(sales, 360, 540);
  const { data: noTaxInv } = await owner.from("invoices").select("subtotal, discount, tax_amount, tax_breakdown, total")
    .eq("id", (noTax.data as { invoice_id: string } | null)?.invoice_id ?? "").maybeSingle();
  await owner.from("tenants").update({ tax_enabled: true }).eq("id", tA);
  check("with tax switched off, the invoice has no tax", !noTax.error && !!noTaxInv && Number(noTaxInv.tax_amount) === 0 &&
    (noTaxInv.tax_breakdown as unknown[]).length === 0 && Number(noTaxInv.total) === Number(noTaxInv.subtotal) - Number(noTaxInv.discount),
    noTax.error?.message ?? JSON.stringify(noTaxInv));

  // ---- website demo requests
  const demoPhone = `+9198${String(Date.now()).slice(-8)}`;
  const demoReq = (n: number) => anon.rpc("submit_demo_request", { p: { full_name: "Verify Visitor", business_name: "Verify Hall", phone: demoPhone, source: `verify-${n}` } });
  const d1 = await demoReq(1);
  check("a signed-out visitor can submit a demo request", !d1.error, d1.error?.message);
  const anonDemo = await anon.from("demo_requests").select("id");
  check("visitors cannot read demo requests", !!anonDemo.error || (anonDemo.data ?? []).length === 0);
  const directDemo = await anon.from("demo_requests").insert({ full_name: "x y", business_name: "x y", phone: demoPhone });
  check("visitors cannot insert demo requests directly", !!directDemo.error);
  const { data: ownerDemo } = await owner.from("demo_requests").select("id");
  check("a business owner cannot read demo requests", (ownerDemo ?? []).length === 0);
  const { data: saDemo } = await superA.from("demo_requests").select("id").eq("phone", demoPhone);
  check("the platform admin sees demo requests", (saDemo ?? []).length === 1);
  await demoReq(2); await demoReq(3);
  const d4 = await demoReq(4);
  check("a fourth demo request from one number in a day is refused", !!d4.error, d4.error?.message);

  // cleanup the bookings created here so the check can be re-run
  const { data: mine } = await owner.from("bookings").select("id").eq("tenant_id", tA).in("event_date", [date, date2, date3]);
  for (const b of mine ?? []) await owner.rpc("cancel_booking", { p_tenant: tA, p_booking: b.id, p_reason: "verify script cleanup" });

  console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
