/**
 * Seeds realistic demo data into a freshly reset database.
 *   npm run db:reset   (supabase db reset + this script)
 *
 * Users are created through the Auth admin API. Historical records are inserted
 * with the service role (so they can be back-dated); upcoming bookings, invoices
 * and payments go through the same RPCs the app uses, signed in as a sales user.
 */
import { config } from "dotenv";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { addDays, format, subDays, subMonths } from "date-fns";

config({ path: ".env.local" });

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!URL || !ANON || !SERVICE) throw new Error("Missing Supabase env vars in .env.local");
if (!/127\.0\.0\.1|localhost/.test(URL) && process.env.ALLOW_REMOTE_SEED !== "1") {
  throw new Error("Refusing to seed a non-local database. Set ALLOW_REMOTE_SEED=1 to override.");
}

export const DEMO_PASSWORD = "Demo@12345";
const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });

// Deterministic PRNG so every reset produces the same data.
let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
const int = (lo: number, hi: number) => Math.floor(lo + rand() * (hi - lo + 1));
const d = (x: Date) => format(x, "yyyy-MM-dd");
const today = new Date();

function must<T>(res: { data: T; error: { message: string } | null }, ctx: string): NonNullable<T> {
  if (res.error) throw new Error(`${ctx}: ${res.error.message}`);
  return res.data as NonNullable<T>;
}

async function createUser(email: string, full_name: string, phone?: string) {
  const res = await admin.auth.admin.createUser({
    email, password: DEMO_PASSWORD, email_confirm: true, user_metadata: { full_name, phone },
  });
  if (res.error) throw new Error(`createUser ${email}: ${res.error.message}`);
  return res.data.user!.id;
}

async function signIn(email: string): Promise<SupabaseClient> {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: DEMO_PASSWORD });
  if (error) throw new Error(`signIn ${email}: ${error.message}`);
  return c;
}

const FIRST = ["Aarav", "Vivaan", "Aditya", "Priya", "Ananya", "Diya", "Karthik", "Lakshmi", "Meera", "Rahul", "Sneha",
  "Arjun", "Kavya", "Rohan", "Divya", "Suresh", "Deepa", "Vikram", "Nithya", "Harish", "Pooja", "Sanjay", "Revathi", "Ganesh", "Isha"];
const LAST = ["Iyer", "Sharma", "Reddy", "Nair", "Menon", "Krishnan", "Pillai", "Rao", "Gupta", "Subramanian", "Patel", "Venkatesh", "Kumar"];
const STREETS = ["12, 2nd Main Road, Anna Nagar", "45, Gandhi Street, T. Nagar", "7/3, Lake View Road, Adyar", "88, 4th Cross, Indiranagar",
  "21, MG Road", "3, Temple Street, Mylapore", "156, ITPL Main Road, Whitefield", "9, Church Street", "64, Velachery Main Road"];
const CITIES = ["Chennai", "Chennai", "Chennai", "Bengaluru", "Bengaluru", "Coimbatore"];
const EVENTS = ["Wedding", "Wedding", "Wedding", "Reception", "Engagement", "Birthday Party", "Corporate Conference", "Seemantham", "Anniversary"];
const SOURCES = ["walk_in", "phone", "website", "whatsapp", "referral", "instagram"];
const ENQUIRY_MSGS = [
  "Looking for a hall for my daughter's wedding, around 800 guests, need veg catering and decoration. Budget about 4 lakhs.",
  "Need a venue for an engagement function, approx 250 people, evening. Do you have parking?",
  "Corporate annual meet for 400 employees with AV setup and lunch. Please share a quote.",
  "Reception for my son, 600 guests, need stage decoration and DJ. Flexible on dates in that month.",
  "Small birthday party for 120 guests, evening slot, need cake table and kids area.",
];

async function main() {
  console.log("Seeding demo data…");

  // ---------------------------------------------------------------- users
  const superId = await createUser("superadmin@getrevvenue.test", "Platform Admin", "+91 98400 00000");
  must(await admin.from("users").update({ is_super_admin: true }).eq("id", superId), "super admin flag");
  // Platform admin login for /admin/login: username "admin", password "admin123".
  const platformAdmin = await admin.auth.admin.createUser({
    email: "admin@admin.getrevvenue.invalid", password: "admin123", email_confirm: true, user_metadata: { full_name: "Platform Admin" },
  });
  if (platformAdmin.error) throw new Error(`createUser admin: ${platformAdmin.error.message}`);
  must(await admin.from("users").update({ is_super_admin: true }).eq("id", platformAdmin.data.user.id), "platform admin flag");

  const U = {
    owner: await createUser("owner@royalorchid.test", "Rajesh Krishnan", "+91 98400 11111"),
    admin: await createUser("admin@royalorchid.test", "Anitha Raman", "+91 98400 22222"),
    manager: await createUser("manager@royalorchid.test", "Senthil Kumar", "+91 98400 33333"),
    salesManager: await createUser("salesmanager@royalorchid.test", "Farah Khan", "+91 98400 44444"),
    sales: await createUser("sales@royalorchid.test", "Priya Natarajan", "+91 98400 55555"),
    accounts: await createUser("accounts@royalorchid.test", "Mohan Das", "+91 98400 66666"),
    staff: await createUser("staff@royalorchid.test", "Ravi Shankar", "+91 98400 77777"),
  };
  const sapphireOwner = await createUser("owner@sapphire.test", "Omar Al Farsi", "+971 50 123 4567");

  // ------------------------------------------------------- tenant A (INR, GST)
  // Only the platform admin can create a business; it names the owner.
  const platform = await signIn("superadmin@getrevvenue.test");
  const ownerClient = await signIn("owner@royalorchid.test");
  const tA = must(await platform.rpc("create_tenant", {
    p_owner: U.owner,
    p_name: "Royal Orchid Celebrations", p_currency: "INR", p_timezone: "Asia/Kolkata", p_locale: "en-IN",
    p_tax_label: "GST", p_tax_components: [{ name: "CGST", rate: 9 }, { name: "SGST", rate: 9 }],
    p_legal_name: "Royal Orchid Celebrations Pvt Ltd", p_tax_id: "33AABCR1234F1Z5",
  }), "create tenant A") as string;
  must(await ownerClient.from("tenants").update({ onboarding_completed: true }).eq("id", tA), "onboarding A");

  const brs = must(await ownerClient.from("branches").insert([
    { tenant_id: tA, name: "Chennai – Anna Nagar", code: "CHN", city: "Chennai", state: "Tamil Nadu", address: "2nd Avenue, Anna Nagar, Chennai 600040", phone: "+91 44 2626 1000" },
    { tenant_id: tA, name: "Bengaluru – Whitefield", code: "BLR", city: "Bengaluru", state: "Karnataka", address: "ITPL Main Road, Whitefield, Bengaluru 560066", phone: "+91 80 4110 2000" },
  ]).select("id, name"), "branches A");
  const [chn, blr] = brs.map((b) => b.id);

  const venues = must(await ownerClient.from("venues").insert([
    { tenant_id: tA, branch_id: chn, name: "Royal Orchid Palace", venue_type: "marriage_hall", address: "2nd Avenue, Anna Nagar", description: "Air-conditioned marriage palace with dining for 600" },
    { tenant_id: tA, branch_id: chn, name: "Orchid Lawns", venue_type: "event_space", address: "Behind Royal Orchid Palace", description: "Open lawn for receptions and sangeet" },
    { tenant_id: tA, branch_id: blr, name: "Orchid Convention Centre", venue_type: "convention_centre", address: "ITPL Main Road", description: "Pillarless convention halls with AV" },
  ]).select("id, name"), "venues A");

  const halls = must(await ownerClient.from("halls").insert([
    { tenant_id: tA, venue_id: venues[0].id, branch_id: chn, name: "Grand Durbar Hall", hall_type: "marriage_hall", capacity_seated: 1200, capacity_floating: 2000, price_full_day: 350000, price_half_day: 200000, amenities: ["AC", "Dining hall", "Bridal suite", "Valet parking", "Generator backup"] },
    { tenant_id: tA, venue_id: venues[0].id, branch_id: chn, name: "Lotus Mini Hall", hall_type: "banquet_hall", capacity_seated: 300, capacity_floating: 450, price_full_day: 90000, price_half_day: 55000, amenities: ["AC", "Stage", "Projector"] },
    { tenant_id: tA, venue_id: venues[1].id, branch_id: chn, name: "Garden Lawn", hall_type: "event_space", capacity_seated: 800, capacity_floating: 1500, price_full_day: 220000, price_half_day: 130000, amenities: ["Open air", "Fairy lights", "Parking"] },
    { tenant_id: tA, venue_id: venues[2].id, branch_id: blr, name: "Crystal Ballroom", hall_type: "convention_centre", capacity_seated: 1000, capacity_floating: 1600, price_full_day: 300000, price_half_day: 180000, amenities: ["AC", "LED wall", "Simultaneous translation", "Green room"] },
    { tenant_id: tA, venue_id: venues[2].id, branch_id: blr, name: "Emerald Banquet", hall_type: "banquet_hall", capacity_seated: 400, capacity_floating: 600, price_full_day: 120000, price_half_day: 70000, amenities: ["AC", "Dance floor", "Bar counter"] },
  ]).select("id, name, branch_id, price_full_day, price_half_day"), "halls A");

  // memberships
  must(await ownerClient.from("tenant_memberships").insert([
    { tenant_id: tA, user_id: U.admin, role_key: "business_admin" },
    { tenant_id: tA, user_id: U.manager, role_key: "branch_manager", branch_id: chn },
    { tenant_id: tA, user_id: U.salesManager, role_key: "sales_manager" },
    { tenant_id: tA, user_id: U.sales, role_key: "sales_executive", branch_id: chn },
    { tenant_id: tA, user_id: U.accounts, role_key: "accountant" },
    { tenant_id: tA, user_id: U.staff, role_key: "staff" },
  ]), "memberships A");

  // ------------------------------------------------------------- customers
  const sales = await signIn("sales@royalorchid.test");
  const custRows = Array.from({ length: 26 }, (_, i) => {
    const name = `${FIRST[i % FIRST.length]} ${pick(LAST)}`;
    return {
      tenant_id: tA, full_name: name, mobile: `+91 9${int(100000000, 999999999)}`,
      email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`,
      address: pick(STREETS), city: pick(CITIES), created_by: U.sales,
    };
  });
  const customers = must(await sales.from("customers").insert(custRows).select("id, full_name"), "customers");

  // ---------------------------------------------------------------- leads
  const statuses = ["new", "new", "contacted", "contacted", "qualified", "qualified", "proposal", "negotiation", "won", "lost"] as const;
  const leadRows = customers.slice(0, 18).map((c, i) => {
    const ev = pick(EVENTS);
    return {
      tenant_id: tA, customer_id: c.id, branch_id: i % 3 === 0 ? blr : chn,
      title: `${ev} – ${c.full_name.split(" ")[0]}`, source: pick(SOURCES), status: statuses[i % statuses.length],
      priority: pick(["low", "medium", "medium", "high"]), event_type: ev, event_date: d(addDays(today, int(10, 150))),
      guest_count: int(100, 1000), estimated_value: int(8, 45) * 10000, assigned_to: pick([U.sales, U.salesManager]),
      next_follow_up: d(addDays(today, int(-2, 7))), created_by: U.sales,
      lost_reason: statuses[i % statuses.length] === "lost" ? "Chose a venue closer to home" : null,
    };
  });
  const leads = must(await sales.from("leads").insert(leadRows).select("id, customer_id, title, status"), "leads");
  must(await sales.from("lead_activities").insert(leads.flatMap((l) => [
    { tenant_id: tA, lead_id: l.id, type: "call", content: "Initial call – discussed dates, guest count and catering needs.", created_by: U.sales },
    { tenant_id: tA, lead_id: l.id, type: pick(["whatsapp", "email", "meeting"]), content: pick([
      "Shared hall photos and price list on WhatsApp.", "Customer visited the venue with family; liked the dining area.",
      "Sent brochure by email; awaiting confirmation on date.", "Asked about decoration packages and parking for 150 cars."]), created_by: U.sales },
  ])), "lead activities");

  // ------------------------------------------- historical bookings (service role)
  // Back-dated confirmed events with invoices and payments → realistic trend charts.
  const taxSplit = (net: number) => {
    const c = Math.round(net * 0.09 * 100) / 100;
    return { breakdown: [{ name: "CGST", rate: 9, amount: c }, { name: "SGST", rate: 9, amount: c }], tax: c * 2, total: net + c * 2 };
  };
  const docNo = async (kind: string, prefix: string) =>
    must(await admin.rpc("next_doc_number", { p_tenant: tA, p_kind: kind, p_prefix: prefix }), "doc number") as string;

  for (let i = 0; i < 26; i++) {
    const created = subDays(subMonths(today, int(0, 5)), int(0, 25));
    const eventDate = addDays(created, int(5, 40));
    if (eventDate >= today) continue;
    const hall = pick(halls);
    const slot = pick(["full_day", "full_day", "evening", "morning"]);
    const price = Number(slot === "full_day" ? hall.price_full_day : hall.price_half_day);
    const cust = customers[18 + (i % 8)] ?? pick(customers);
    const t = taxSplit(price);
    const { data: bk, error: bkErr } = await admin.from("bookings").insert({
      tenant_id: tA, booking_number: await docNo("booking", "BK"), customer_id: cust.id, branch_id: hall.branch_id,
      event_date: d(eventDate), slot, event_type: pick(EVENTS), guest_count: int(150, 900), status: "completed",
      total_amount: t.total, currency: "INR", created_by: U.sales, created_at: created.toISOString(),
    }).select("id").single();
    if (bkErr) throw new Error(bkErr.message);
    const ins = await admin.from("booking_halls").insert({ tenant_id: tA, booking_id: bk!.id, hall_id: hall.id, event_date: d(eventDate), slot });
    if (ins.error) { await admin.from("bookings").delete().eq("id", bk!.id); continue; } // overlapping random date – skip
    const paidAll = rand() > 0.15;
    const amountPaid = paidAll ? t.total : Math.round(t.total * 0.5);
    const inv = must(await admin.from("invoices").insert({
      tenant_id: tA, invoice_number: await docNo("invoice", "INV"), booking_id: bk!.id, customer_id: cust.id, branch_id: hall.branch_id,
      issue_date: d(created), due_date: d(addDays(created, 7)), status: paidAll ? "paid" : "partially_paid",
      subtotal: price, tax_label: "GST", tax_breakdown: t.breakdown, tax_amount: t.tax, total: t.total, amount_paid: amountPaid,
      currency: "INR", created_by: U.sales, created_at: created.toISOString(),
    }).select("id").single(), "invoice");
    must(await admin.from("invoice_items").insert({ tenant_id: tA, invoice_id: inv.id, hall_id: hall.id,
      description: `${hall.name} hire – ${slot.replace("_", " ")} (${format(eventDate, "dd MMM yyyy")})`, quantity: 1, unit_price: price }), "invoice item");
    const advance = Math.round(t.total * 0.5);
    must(await admin.from("payments").insert([
      { tenant_id: tA, invoice_id: inv.id, customer_id: cust.id, amount: advance, method: pick(["upi", "bank_transfer", "card"]), reference: `UTR${int(100000000, 999999999)}`, paid_at: addDays(created, 1).toISOString(), recorded_by: U.accounts },
      ...(paidAll ? [{ tenant_id: tA, invoice_id: inv.id, customer_id: cust.id, amount: Math.round((t.total - advance) * 100) / 100, method: pick(["cash", "bank_transfer", "cheque"]), reference: `CHQ${int(1000, 9999)}`, paid_at: subDays(eventDate, 2).toISOString(), recorded_by: U.accounts }] : []),
    ]), "payments");
  }

  // ------------------------------------------------ enquiries + live workflow
  const enquiries: { id: string; customer_id: string; hall_id: string; event_date: string; slot: string; event_type: string; guest_count: number }[] = [];
  for (let i = 0; i < 16; i++) {
    const hall = halls[i % halls.length];
    const c = customers[i];
    const lead = leads.find((l) => l.customer_id === c.id);
    const row = {
      tenant_id: tA, customer_id: c.id, lead_id: lead?.id ?? null, branch_id: hall.branch_id, hall_id: hall.id,
      event_date: d(addDays(today, 6 + i * 5)), slot: pick(["full_day", "evening", "morning", "full_day"]),
      event_type: pick(EVENTS), guest_count: int(120, 900), budget: int(10, 40) * 10000,
      message: pick(ENQUIRY_MSGS), assigned_to: U.sales, created_by: U.sales,
    };
    const e = must(await sales.from("enquiries").insert(row).select("id, customer_id, hall_id, event_date, slot, event_type, guest_count").single(), "enquiry");
    enquiries.push(e);
  }

  // Quotations for some enquiries (via RPC)
  for (const e of enquiries.slice(0, 6)) {
    const hall = halls.find((h) => h.id === e.hall_id)!;
    const price = Number(e.slot === "full_day" ? hall.price_full_day : hall.price_half_day);
    must(await sales.rpc("save_quotation", { p_tenant: tA, p: {
      customer_id: e.customer_id, enquiry_id: e.id, branch_id: hall.branch_id, event_date: e.event_date, slot: e.slot,
      status: "sent", discount: 5000, notes: "Includes basic stage decoration and 4 hours of AC in dining.",
      items: [
        { hall_id: hall.id, description: `${hall.name} – ${e.slot.replace("_", " ")}`, quantity: 1, unit_price: price },
        { description: "Floral stage decoration", quantity: 1, unit_price: 35000 },
        { description: "Veg lunch per plate", quantity: e.guest_count, unit_price: 450 },
      ] } }), "quotation");
  }

  // Confirm bookings for some enquiries → invoices; record payments (real RPCs)
  const accounts = await signIn("accounts@royalorchid.test");
  for (const e of enquiries.slice(6, 12)) {
    const res = must(await sales.rpc("confirm_booking", { p_tenant: tA, p: {
      customer_id: e.customer_id, enquiry_id: e.id, hall_ids: [e.hall_id], event_date: e.event_date, slot: e.slot,
      event_type: e.event_type, guest_count: e.guest_count } }), "confirm booking") as { invoice_id: string };
    const inv = must(await accounts.from("invoices").select("total").eq("id", res.invoice_id).single(), "invoice read");
    must(await accounts.rpc("record_payment", { p_tenant: tA, p_invoice: res.invoice_id,
      p_amount: Math.round(Number(inv.total) * 0.3), p_method: "upi", p_reference: `UPI${int(10000000, 99999999)}` }), "advance payment");
  }

  // A temporary hold
  must(await sales.rpc("place_hold", { p_tenant: tA, p_hall: halls[1].id, p_date: d(addDays(today, 3)), p_slot: "evening",
    p_customer: customers[20].id, p_enquiry: null }), "hold");

  // ------------------------------------------------------ tenant B (AED, VAT)
  const sapphire = await signIn("owner@sapphire.test");
  const tB = must(await platform.rpc("create_tenant", {
    p_owner: sapphireOwner,
    p_name: "Sapphire Events Dubai", p_currency: "AED", p_timezone: "Asia/Dubai", p_locale: "en-AE",
    p_tax_label: "VAT", p_tax_components: [{ name: "VAT", rate: 5 }], p_legal_name: "Sapphire Events LLC", p_tax_id: "100234567800003",
  }), "create tenant B") as string;
  must(await sapphire.from("tenants").update({ onboarding_completed: true, invoice_prefix: "SE" }).eq("id", tB), "onboarding B");
  const bB = must(await sapphire.from("branches").insert({ tenant_id: tB, name: "Dubai Marina", city: "Dubai", country: "UAE", address: "Marina Walk, Dubai" }).select("id").single(), "branch B");
  const vB = must(await sapphire.from("venues").insert({ tenant_id: tB, branch_id: bB.id, name: "Sapphire Ballrooms", venue_type: "banquet_hall" }).select("id").single(), "venue B");
  const hB = must(await sapphire.from("halls").insert([
    { tenant_id: tB, venue_id: vB.id, branch_id: bB.id, name: "Pearl Ballroom", capacity_seated: 500, capacity_floating: 800, price_full_day: 45000, price_half_day: 28000, amenities: ["AC", "Sea view"] },
    { tenant_id: tB, venue_id: vB.id, branch_id: bB.id, name: "Coral Room", capacity_seated: 120, capacity_floating: 180, price_full_day: 12000, price_half_day: 7500, amenities: ["AC"] },
  ]).select("id"), "halls B");
  const cB = must(await sapphire.from("customers").insert([
    { tenant_id: tB, full_name: "Layla Hassan", mobile: "+971 50 555 0101", address: "JBR, Dubai", city: "Dubai" },
    { tenant_id: tB, full_name: "James Whitaker", mobile: "+971 55 555 0202", address: "Downtown, Dubai", city: "Dubai" },
  ]).select("id"), "customers B");
  const rB = must(await sapphire.rpc("confirm_booking", { p_tenant: tB, p: {
    customer_id: cB[0].id, hall_ids: [hB[0].id], event_date: d(addDays(today, 20)), slot: "evening", event_type: "Wedding", guest_count: 350 } }), "booking B") as { invoice_id: string };
  must(await sapphire.rpc("record_payment", { p_tenant: tB, p_invoice: rB.invoice_id, p_amount: 10000, p_method: "card", p_reference: "VISA-4412" }), "payment B");

  console.log("\nDone. Demo password for every account:", DEMO_PASSWORD);
  console.table([
    ["superadmin@getrevvenue.test", "Super Admin (platform)"],
    ["owner@royalorchid.test", "Business Owner – Royal Orchid (INR, GST)"],
    ["admin@royalorchid.test", "Business Admin"],
    ["manager@royalorchid.test", "Branch Manager (Chennai)"],
    ["salesmanager@royalorchid.test", "Sales Manager"],
    ["sales@royalorchid.test", "Sales Executive"],
    ["accounts@royalorchid.test", "Accountant"],
    ["staff@royalorchid.test", "Staff (read-only)"],
    ["owner@sapphire.test", "Business Owner – Sapphire (AED, VAT)"],
  ]);
}

main().catch((e) => { console.error(e); process.exit(1); });
