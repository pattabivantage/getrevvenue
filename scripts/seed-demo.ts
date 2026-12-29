/**
 * Adds ONE demo business with realistic sample data to an existing database (local or live),
 * without touching any other business. Every demo account signs in with a mobile number.
 *
 *   npx tsx scripts/seed-demo.ts            add the demo business
 *   npx tsx scripts/seed-demo.ts --remove   delete the demo business and its demo accounts
 *
 * Reads Supabase settings from .env.local, or from the file named in DEMO_ENV_FILE.
 * A non-local database needs ALLOW_REMOTE_SEED=1.
 *
 * Creating a business needs a platform admin, so the demo owner is made platform admin only
 * for the create_tenant call and the flag is removed straight after (also if anything fails).
 */
import { config } from "dotenv";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { addDays, format, subDays, subMonths } from "date-fns";

config({ path: process.env.DEMO_ENV_FILE || ".env.local" });

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!URL || !ANON || !SERVICE) throw new Error("Missing Supabase settings (URL, anon key, service role key)");
if (!/127\.0\.0\.1|localhost/.test(URL) && process.env.ALLOW_REMOTE_SEED !== "1") {
  throw new Error("Refusing to write to a non-local database. Set ALLOW_REMOTE_SEED=1 to override.");
}

export const DEMO_BUSINESS = "Orchid Celebrations (Demo)";
export const DEMO_PASSWORD = "Demo@12345";
// Mobile logins. Kept to one obviously artificial block of numbers.
const ACCOUNTS = {
  owner: { phone: "+919000000001", name: "Rajesh Krishnan (Demo Owner)" },
  manager: { phone: "+919000000002", name: "Senthil Kumar (Demo Manager)" },
  sales: { phone: "+919000000003", name: "Priya Natarajan (Demo Sales)" },
  accounts: { phone: "+919000000004", name: "Mohan Das (Demo Accounts)" },
} as const;
const emailFor = (phone: string) => `${phone.replace(/\D/g, "")}@mobile.getrevvenue.invalid`;

const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });

let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)];
const int = (lo: number, hi: number) => Math.floor(lo + rand() * (hi - lo + 1));
const d = (x: Date) => format(x, "yyyy-MM-dd");
const today = new Date();

function must<T>(res: { data: T; error: { message: string } | null }, ctx: string): NonNullable<T> {
  if (res.error) throw new Error(`${ctx}: ${res.error.message}`);
  return res.data as NonNullable<T>;
}

async function signIn(phone: string): Promise<SupabaseClient> {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email: emailFor(phone), password: DEMO_PASSWORD });
  if (error) throw new Error(`sign in ${phone}: ${error.message}`);
  return c;
}

async function findUserIds(): Promise<Record<string, string>> {
  const emails = new Set(Object.values(ACCOUNTS).map((a) => emailFor(a.phone)));
  const found: Record<string, string> = {};
  for (let page = 1; page < 100; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`list users: ${error.message}`);
    for (const u of data.users) if (u.email && emails.has(u.email)) found[u.email] = u.id;
    if (data.users.length < 1000) break;
  }
  return found;
}

async function remove() {
  const { data: t } = await admin.from("tenants").select("id").eq("name", DEMO_BUSINESS);
  for (const row of t ?? []) {
    must(await admin.from("tenants").delete().eq("id", row.id), "delete demo business");
    console.log("Deleted business", DEMO_BUSINESS);
  }
  for (const [email, id] of Object.entries(await findUserIds())) {
    const { error } = await admin.auth.admin.deleteUser(id);
    console.log(error ? `Could not delete ${email}: ${error.message}` : `Deleted account ${email.split("@")[0]}`);
  }
}

const FIRST = ["Aarav", "Vivaan", "Aditya", "Priya", "Ananya", "Diya", "Karthik", "Lakshmi", "Meera", "Rahul", "Sneha",
  "Arjun", "Kavya", "Rohan", "Divya", "Suresh", "Deepa", "Vikram", "Nithya", "Harish", "Pooja", "Sanjay", "Revathi", "Ganesh", "Isha", "Bala"];
const LAST = ["Iyer", "Sharma", "Reddy", "Nair", "Menon", "Krishnan", "Pillai", "Rao", "Gupta", "Subramanian", "Patel", "Venkatesh", "Kumar"];
const STREETS = ["12, 2nd Main Road, Anna Nagar", "45, Gandhi Street, T. Nagar", "7/3, Lake View Road, Adyar", "88, 4th Cross, Indiranagar",
  "21, MG Road", "3, Temple Street, Mylapore", "156, ITPL Main Road, Whitefield", "9, Church Street", "64, Velachery Main Road"];
const CITIES = ["Chennai", "Chennai", "Chennai", "Bengaluru", "Bengaluru", "Coimbatore"];
const EVENTS = ["Wedding", "Wedding", "Wedding", "Reception", "Engagement", "Birthday Party", "Corporate Conference", "Seemantham", "Anniversary"];
const SOURCES = ["walk_in", "phone", "website", "whatsapp", "referral", "instagram"];
const REFERRERS = ["Karthi (agent)", "Old customer – Suresh", "Wedding planner – Meera Events", "Temple priest", "Instagram ad"];
const ENQUIRY_MSGS = [
  "Looking for a hall for my daughter's wedding, around 800 guests, need veg catering and decoration. Budget about 4 lakhs.",
  "Need a venue for an engagement function, approx 250 people, evening. Do you have parking?",
  "Corporate annual meet for 400 employees with AV setup and lunch. Please share a quote.",
  "Reception for my son, 600 guests, need stage decoration and DJ. Flexible on dates in that month.",
  "Small birthday party for 120 guests, evening slot, need cake table and kids area.",
];
// Customer mobiles in the same artificial block as the logins: +91 90000 1xxxx.
const custMobile = (i: number) => `+9190000${String(10000 + i * 37).padStart(5, "0")}`;

async function add() {
  const { data: existing } = await admin.from("tenants").select("id").eq("name", DEMO_BUSINESS);
  if (existing?.length) throw new Error(`"${DEMO_BUSINESS}" already exists. Run with --remove first to recreate it.`);
  const taken = await findUserIds();
  if (Object.keys(taken).length) throw new Error(`Demo mobile numbers already have accounts: ${Object.keys(taken).join(", ")}. Run with --remove first.`);

  console.log(`Adding "${DEMO_BUSINESS}" to ${new globalThis.URL(URL).host} …`);
  const U = {} as Record<keyof typeof ACCOUNTS, string>;
  for (const [k, a] of Object.entries(ACCOUNTS) as [keyof typeof ACCOUNTS, (typeof ACCOUNTS)[keyof typeof ACCOUNTS]][]) {
    const res = await admin.auth.admin.createUser({
      email: emailFor(a.phone), password: DEMO_PASSWORD, email_confirm: true, user_metadata: { full_name: a.name, phone: a.phone },
    });
    if (res.error) throw new Error(`create account ${a.phone}: ${res.error.message}`);
    U[k] = res.data.user!.id;
  }

  // ---------------------------------------------------------------- business
  let tA: string;
  must(await admin.from("users").update({ is_super_admin: true }).eq("id", U.owner), "temporary platform flag");
  try {
    const owner = await signIn(ACCOUNTS.owner.phone);
    tA = must(await owner.rpc("create_tenant", {
      p_owner: U.owner, p_name: DEMO_BUSINESS, p_currency: "INR", p_timezone: "Asia/Kolkata", p_locale: "en-IN",
      p_tax_label: "GST", p_tax_components: [{ name: "CGST", rate: 9 }, { name: "SGST", rate: 9 }],
      p_legal_name: "Orchid Celebrations Demo Pvt Ltd", p_tax_id: null,
    }), "create business") as string;
  } finally {
    const r = await admin.from("users").update({ is_super_admin: false }).eq("id", U.owner);
    if (r.error) console.error("WARNING: could not remove the temporary platform-admin flag from the demo owner:", r.error.message);
  }
  const owner = await signIn(ACCOUNTS.owner.phone);
  must(await owner.from("tenants").update({ onboarding_completed: true }).eq("id", tA), "onboarding");
  // Demo flag (AI off, passwords and team locked). Only the service role may set it.
  must(await admin.from("tenants").update({ is_demo: true }).eq("id", tA), "demo flag");

  const brs = must(await owner.from("branches").insert([
    { tenant_id: tA, name: "Chennai – Anna Nagar", code: "CHN", city: "Chennai", state: "Tamil Nadu", address: "2nd Avenue, Anna Nagar, Chennai 600040" },
    { tenant_id: tA, name: "Bengaluru – Whitefield", code: "BLR", city: "Bengaluru", state: "Karnataka", address: "ITPL Main Road, Whitefield, Bengaluru 560066" },
  ]).select("id, code"), "branches");
  const chn = brs.find((b) => b.code === "CHN")!.id, blr = brs.find((b) => b.code === "BLR")!.id;
  const venues = must(await owner.from("venues").insert([
    { tenant_id: tA, branch_id: chn, name: "Orchid Palace", venue_type: "marriage_hall", address: "2nd Avenue, Anna Nagar", description: "Air-conditioned marriage palace with dining for 600" },
    { tenant_id: tA, branch_id: chn, name: "Orchid Lawns", venue_type: "event_space", address: "Behind Orchid Palace", description: "Open lawn for receptions and sangeet" },
    { tenant_id: tA, branch_id: blr, name: "Orchid Convention Centre", venue_type: "convention_centre", address: "ITPL Main Road", description: "Pillarless convention halls with AV" },
  ]).select("id"), "venues");
  const halls = must(await owner.from("halls").insert([
    { tenant_id: tA, venue_id: venues[0].id, branch_id: chn, name: "Grand Durbar Hall", hall_type: "marriage_hall", capacity_seated: 1200, capacity_floating: 2000, price_full_day: 350000, price_half_day: 200000, amenities: ["AC", "Dining hall", "Bridal suite", "Valet parking", "Generator backup"] },
    { tenant_id: tA, venue_id: venues[0].id, branch_id: chn, name: "Lotus Mini Hall", hall_type: "banquet_hall", capacity_seated: 300, capacity_floating: 450, price_full_day: 90000, price_half_day: 55000, amenities: ["AC", "Stage", "Projector"] },
    { tenant_id: tA, venue_id: venues[1].id, branch_id: chn, name: "Garden Lawn", hall_type: "event_space", capacity_seated: 800, capacity_floating: 1500, price_full_day: 220000, price_half_day: 130000, amenities: ["Open air", "Fairy lights", "Parking"] },
    { tenant_id: tA, venue_id: venues[2].id, branch_id: blr, name: "Crystal Ballroom", hall_type: "convention_centre", capacity_seated: 1000, capacity_floating: 1600, price_full_day: 300000, price_half_day: 180000, amenities: ["AC", "LED wall", "Green room"] },
    { tenant_id: tA, venue_id: venues[2].id, branch_id: blr, name: "Emerald Banquet", hall_type: "banquet_hall", capacity_seated: 400, capacity_floating: 600, price_full_day: 120000, price_half_day: 70000, amenities: ["AC", "Dance floor"] },
  ]).select("id, name, branch_id, price_full_day, price_half_day"), "halls");

  must(await owner.from("tenant_memberships").insert([
    { tenant_id: tA, user_id: U.manager, role_key: "branch_manager", branch_id: chn },
    { tenant_id: tA, user_id: U.sales, role_key: "sales_executive" },
    { tenant_id: tA, user_id: U.accounts, role_key: "accountant" },
  ]), "team");

  // ---------------------------------------------------------------- customers
  const sales = await signIn(ACCOUNTS.sales.phone);
  const custRows = Array.from({ length: 26 }, (_, i) => {
    const name = `${FIRST[i % FIRST.length]} ${pick(LAST)}`;
    return {
      tenant_id: tA, full_name: name, mobile: custMobile(i), alt_mobile: i % 4 === 0 ? custMobile(i + 100) : null,
      email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`,
      address: pick(STREETS), city: pick(CITIES), created_by: U.sales,
    };
  });
  const customers = must(await sales.from("customers").insert(custRows).select("id, full_name"), "customers");

  // ---------------------------------------------------------------- leads
  const statuses = ["new", "new", "contacted", "contacted", "qualified", "qualified", "proposal", "negotiation", "won", "lost"] as const;
  const leads = must(await sales.from("leads").insert(customers.slice(0, 18).map((c, i) => {
    const ev = pick(EVENTS);
    return {
      tenant_id: tA, customer_id: c.id, branch_id: i % 3 === 0 ? blr : chn,
      title: `${ev} – ${c.full_name.split(" ")[0]}`, source: pick(SOURCES), status: statuses[i % statuses.length],
      priority: pick(["low", "medium", "medium", "high"]), event_type: ev, event_date: d(addDays(today, int(10, 150))),
      guest_count: int(100, 1000), estimated_value: int(8, 45) * 10000, assigned_to: U.sales,
      next_follow_up: d(addDays(today, int(-2, 7))), created_by: U.sales,
      lost_reason: statuses[i % statuses.length] === "lost" ? "Chose a venue closer to home" : null,
    };
  })).select("id, customer_id"), "leads");
  must(await sales.from("lead_activities").insert(leads.flatMap((l) => [
    { tenant_id: tA, lead_id: l.id, type: "call", content: "Initial call – discussed dates, guest count and catering needs.", created_by: U.sales },
    { tenant_id: tA, lead_id: l.id, type: pick(["whatsapp", "email", "meeting"]), content: pick([
      "Shared hall photos and price list on WhatsApp.", "Customer visited the venue with family; liked the dining area.",
      "Sent brochure by email; awaiting confirmation on date.", "Asked about decoration packages and parking for 150 cars."]), created_by: U.sales },
  ])), "lead activities");

  // Slot hours for direct inserts of past events.
  const slotHours: Record<string, { start: number; end: number }> = {};
  for (const s of ["morning", "evening", "full_day"]) {
    const r = must(await sales.rpc("slot_times", { p_tenant: tA, p_slot: s }), `slot ${s}`) as { start_min: number; end_min: number }[];
    slotHours[s] = { start: r[0].start_min, end: r[0].end_min };
  }

  // ------------------------------------------- past events (service role, back-dated) → trend charts
  const taxSplit = (net: number) => {
    const c = Math.round(net * 0.09 * 100) / 100;
    return { breakdown: [{ name: "CGST", rate: 9, amount: c }, { name: "SGST", rate: 9, amount: c }], tax: c * 2, total: net + c * 2 };
  };
  const docNo = async (kind: string, prefix: string) =>
    must(await admin.rpc("next_doc_number", { p_tenant: tA, p_kind: kind, p_prefix: prefix }), "doc number") as string;

  let past = 0;
  for (let i = 0; i < 30; i++) {
    const created = subDays(subMonths(today, int(0, 5)), int(0, 25));
    const eventDate = addDays(created, int(5, 40));
    if (eventDate >= today) continue;
    const hall = pick(halls);
    const slot = pick(["full_day", "full_day", "evening", "morning"]);
    const hire = Number(slot === "full_day" ? hall.price_full_day : hall.price_half_day);
    const ac = pick([0, 15000, 25000]), eb = pick([0, 5000, 8000]);
    const net = hire + ac + eb;
    const t = taxSplit(net);
    const cust = customers[18 + (i % 8)] ?? pick(customers);
    const { data: bk, error: bkErr } = await admin.from("bookings").insert({
      tenant_id: tA, booking_number: await docNo("booking", "BK"), customer_id: cust.id, branch_id: hall.branch_id,
      event_date: d(eventDate), slot, start_min: slotHours[slot].start, end_min: slotHours[slot].end,
      event_type: pick(EVENTS), guest_count: int(150, 900), status: "completed",
      total_amount: t.total, currency: "INR", created_by: U.sales, created_at: created.toISOString(),
      referred_by: rand() > 0.6 ? pick(REFERRERS) : null, food_service: pick(["buffet", "dine"]), ac_charge: ac, eb_charge: eb,
    }).select("id").single();
    if (bkErr) throw new Error(`past booking: ${bkErr.message}`);
    const ins = await admin.from("booking_halls").insert({
      tenant_id: tA, booking_id: bk!.id, hall_id: hall.id, event_date: d(eventDate), slot,
      start_min: slotHours[slot].start, end_min: slotHours[slot].end,
    });
    if (ins.error) { await admin.from("bookings").delete().eq("id", bk!.id); continue; } // clashing random date – skip
    const paidAll = rand() > 0.15;
    const inv = must(await admin.from("invoices").insert({
      tenant_id: tA, invoice_number: await docNo("invoice", "INV"), booking_id: bk!.id, customer_id: cust.id, branch_id: hall.branch_id,
      issue_date: d(created), due_date: d(addDays(created, 7)), status: paidAll ? "paid" : "partially_paid",
      subtotal: net, tax_label: "GST", tax_breakdown: t.breakdown, tax_amount: t.tax, total: t.total,
      amount_paid: paidAll ? t.total : Math.round(t.total * 0.5), currency: "INR", created_by: U.sales, created_at: created.toISOString(),
    }).select("id").single(), "past invoice");
    must(await admin.from("invoice_items").insert([
      { tenant_id: tA, invoice_id: inv.id, hall_id: hall.id, description: `${hall.name} hire – ${slot.replace("_", " ")} (${format(eventDate, "dd MMM yyyy")})`, quantity: 1, unit_price: hire },
      ...(ac ? [{ tenant_id: tA, invoice_id: inv.id, description: "AC charge", quantity: 1, unit_price: ac }] : []),
      ...(eb ? [{ tenant_id: tA, invoice_id: inv.id, description: "EB charge", quantity: 1, unit_price: eb }] : []),
    ]), "past invoice items");
    const advance = Math.round(t.total * 0.5);
    must(await admin.from("payments").insert([
      { tenant_id: tA, invoice_id: inv.id, customer_id: cust.id, amount: advance, method: pick(["upi", "bank_transfer", "card"]), reference: `UTR${int(100000000, 999999999)}`, paid_at: addDays(created, 1).toISOString(), recorded_by: U.accounts },
      ...(paidAll ? [{ tenant_id: tA, invoice_id: inv.id, customer_id: cust.id, amount: Math.round((t.total - advance) * 100) / 100, method: pick(["cash", "bank_transfer", "cheque"]), reference: `CHQ${int(1000, 9999)}`, paid_at: subDays(eventDate, 2).toISOString(), recorded_by: U.accounts }] : []),
    ]), "past payments");
    past++;
  }

  // ------------------------------------------------ enquiries, quotations, upcoming bookings (app RPCs)
  const enquiries: { id: string; customer_id: string; hall_id: string; event_date: string; slot: string; event_type: string; guest_count: number }[] = [];
  for (let i = 0; i < 16; i++) {
    const hall = halls[i % halls.length];
    enquiries.push(must(await sales.from("enquiries").insert({
      tenant_id: tA, customer_id: customers[i].id, lead_id: leads.find((l) => l.customer_id === customers[i].id)?.id ?? null,
      branch_id: hall.branch_id, hall_id: hall.id, event_date: d(addDays(today, 6 + i * 5)), slot: pick(["full_day", "evening", "morning", "full_day"]),
      event_type: pick(EVENTS), guest_count: int(120, 900), budget: int(10, 40) * 10000,
      message: pick(ENQUIRY_MSGS), assigned_to: U.sales, created_by: U.sales,
    }).select("id, customer_id, hall_id, event_date, slot, event_type, guest_count").single(), "enquiry"));
  }
  for (const e of enquiries.slice(0, 6)) {
    const hall = halls.find((h) => h.id === e.hall_id)!;
    must(await sales.rpc("save_quotation", { p_tenant: tA, p: {
      customer_id: e.customer_id, enquiry_id: e.id, branch_id: hall.branch_id, event_date: e.event_date, slot: e.slot,
      status: "sent", discount: 5000, notes: "Includes basic stage decoration and 4 hours of AC in dining.",
      items: [
        { hall_id: hall.id, description: `${hall.name} – ${e.slot.replace("_", " ")}`, quantity: 1, unit_price: Number(e.slot === "full_day" ? hall.price_full_day : hall.price_half_day) },
        { description: "Floral stage decoration", quantity: 1, unit_price: 35000 },
        { description: "Veg lunch per plate", quantity: e.guest_count, unit_price: 450 },
      ] } }), "quotation");
  }
  const accounts = await signIn(ACCOUNTS.accounts.phone);
  let upcoming = 0;
  for (const [n, e] of enquiries.slice(6, 12).entries()) {
    const res = must(await sales.rpc("confirm_booking", { p_tenant: tA, p: {
      customer_id: e.customer_id, enquiry_id: e.id, hall_ids: [e.hall_id], event_date: e.event_date, slot: e.slot,
      event_type: e.event_type, guest_count: e.guest_count, discount: n % 2 ? 10000 : 0,
      referred_by: n % 3 === 0 ? pick(REFERRERS) : "", food_service: n % 2 ? "buffet" : "dine",
      ac_charge: 20000, eb_charge: 6000,
    } }), "confirm booking") as { invoice_id: string };
    const inv = must(await accounts.from("invoices").select("total").eq("id", res.invoice_id).single(), "invoice read");
    must(await accounts.rpc("record_payment", { p_tenant: tA, p_invoice: res.invoice_id,
      p_amount: Math.round(Number(inv.total) * 0.3), p_method: "upi", p_reference: `UPI${int(10000000, 99999999)}` }), "advance payment");
    upcoming++;
  }
  // A booking with custom hours (morning muhurtham 6–10 AM).
  const custom = must(await sales.rpc("confirm_booking", { p_tenant: tA, p: {
    customer_id: customers[24].id, hall_ids: [halls[0].id, halls[1].id], event_date: d(addDays(today, 45)), slot: "morning",
    start_min: 360, end_min: 600, event_type: "Wedding", guest_count: 120, referred_by: "Karthi (agent)", food_service: "dine",
    ac_charge: 15000, eb_charge: 5000, notes: "Muhurtham 7.30–9.00 AM. Advance Rs 30,000 paid in cash.",
  } }), "custom-hours booking") as { invoice_id: string };
  must(await accounts.rpc("record_payment", { p_tenant: tA, p_invoice: custom.invoice_id, p_amount: 30000, p_method: "cash", p_reference: "" }), "cash advance");
  upcoming++;

  must(await sales.rpc("place_hold", { p_tenant: tA, p_hall: halls[1].id, p_date: d(addDays(today, 3)), p_slot: "evening",
    p_customer: customers[20].id, p_enquiry: null }), "hold");

  console.log(`Done: ${customers.length} customers, ${leads.length} leads, ${enquiries.length} enquiries, 6 quotations, ${past} past and ${upcoming} upcoming bookings.`);
  console.log(`\nDemo logins (password ${DEMO_PASSWORD}):`);
  for (const [role, a] of Object.entries(ACCOUNTS)) console.log(`  ${role.padEnd(9)} ${a.phone.replace("+91", "")}`);
}

(process.argv.includes("--remove") ? remove() : add()).catch((e) => {
  console.error("FAILED:", e instanceof Error ? e.message : e);
  process.exit(1);
});
