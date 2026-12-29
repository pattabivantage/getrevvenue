import {
  Bot, CalendarCheck, CalendarClock, ClipboardList, Combine, FileText, IndianRupee, LayoutDashboard,
  Building2, ShieldCheck, Users, Receipt, Clock, Smartphone, type LucideIcon,
} from "lucide-react";

/** Everything the public website says about the product, in one place so it is easy to edit. */

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://getrevvenue.vercel.app";

export const NAV = [
  { href: "/features", label: "Features" },
  { href: "/pricing", label: "Pricing" },
  { href: "/blog", label: "Blog" },
] as const;

export type Feature = { icon: LucideIcon; title: string; body: string; points?: string[] };

/** The headline features, shown on the home page. */
export const HIGHLIGHTS: Feature[] = [
  { icon: CalendarCheck, title: "Availability in seconds", body: "Pick a date and time and see every free hall across all your branches, with the price for exactly that booking." },
  { icon: ShieldCheck, title: "No double bookings, ever", body: "Every booking is checked and locked in the database at the moment it is confirmed, even when two staff book at once." },
  { icon: Receipt, title: "Booking to invoice in one step", body: "Confirming a booking reserves the halls and issues the invoice together, with GST worked out for you or switched off." },
  { icon: Bot, title: "An AI assistant that knows your venue", body: "Ask about bookings, dues or this month's revenue in plain language. It drafts quotations and follow-ups; your team approves." },
];

/** The full feature list, grouped, for the Features page. */
export const FEATURE_GROUPS: { id: string; title: string; intro: string; features: Feature[] }[] = [
  {
    id: "bookings", title: "Bookings & availability", intro: "One calendar for every hall in every branch, with the rules that stop clashes built in.",
    features: [
      { icon: CalendarCheck, title: "Live availability", body: "Search a date and time across branches. Free halls show their capacity and the price for that slot; booked ones say why.", points: ["Filter by branch", "Holds and bookings shown", "Book straight from the result"] },
      { icon: CalendarClock, title: "Named slots or any hours", body: "Keep Morning, Evening and Full day, add your own slots, or book any start and end time, such as a 4-hour birthday party.", points: ["Slots editable per business", "Cleaning buffer between events", "Half-hour precision"] },
      { icon: Combine, title: "Combined halls", body: "Sell two or more halls as one large hall with its own name, capacity and price. Booking it blocks each hall inside it, and the other way round." },
      { icon: ClipboardList, title: "Calendar and hall-by-day views", body: "See the month at a glance, or every hall by day with morning and evening halves, holds in a different colour." },
    ],
  },
  {
    id: "sales", title: "Enquiries, leads & quotations", intro: "Turn every call and WhatsApp message into a tracked enquiry, and follow it up until it books.",
    features: [
      { icon: Smartphone, title: "Enquiries from anywhere", body: "Paste a WhatsApp or email message and the AI fills in the date, guests, budget and services for you. Existing customers are found by mobile number." },
      { icon: Users, title: "Lead pipeline", body: "A board of leads by stage, with calls, visits and notes logged against each, and AI suggestions on who to call first." },
      { icon: FileText, title: "Quotations", body: "Hall and service lines, discounts and a live tax preview. Print it, and turn an accepted quote into a booking in one click." },
      { icon: Clock, title: "Temporary holds", body: "Hold a hall for a customer while they decide. Holds expire on their own so the date is not lost." },
    ],
  },
  {
    id: "money", title: "Billing & payments", intro: "Invoices that are right first time, and a clear view of what is still owed.",
    features: [
      { icon: Receipt, title: "Automatic invoices", body: "Every confirmed booking gets a numbered invoice. GST (CGST + SGST or IGST), VAT or no tax, with prices inclusive or exclusive of tax." },
      { icon: IndianRupee, title: "Advance and part payments", body: "Record cash, UPI, card or bank transfers against an invoice. The balance updates and overpayments are refused." },
      { icon: IndianRupee, title: "Flexible hall pricing", body: "Full-day and half-day prices plus hour bands, such as up to 4 hours. Each booking is charged the best price that covers it." },
    ],
  },
  {
    id: "business", title: "Run the whole business", intro: "Built for owners with more than one hall, and for the team that runs them.",
    features: [
      { icon: Building2, title: "Branches, venues and halls", body: "Model your business as it is: several branches, venues in each, and halls in each venue, with capacities and amenities." },
      { icon: ShieldCheck, title: "Roles and permissions", body: "Owner, admin, branch manager, sales manager, sales executive, accountant and staff. Each sees and does only what their role allows." },
      { icon: LayoutDashboard, title: "Dashboard and reports", body: "Revenue collected and invoiced, hall utilisation, conversion and upcoming events, with reports by branch, hall, event type and lead source." },
      { icon: Bot, title: "AI business assistant", body: "Ask questions about your own data and get answers in seconds. It drafts quotations and messages, and nothing is saved until a person approves it." },
    ],
  },
];

/** Who the product is for. */
export const AUDIENCES = ["Marriage halls", "Banquet halls", "Convention centres", "Party halls", "Hotel event spaces", "Community halls"];

/** How it works, on the home page. */
export const STEPS = [
  { title: "Enquiry", body: "A call or WhatsApp message becomes an enquiry in seconds, linked to the customer by mobile number." },
  { title: "Check & hold", body: "See which halls are free for that date and time, and hold one while the customer decides." },
  { title: "Quote", body: "Send a quotation with halls, services, discount and tax worked out." },
  { title: "Book & bill", body: "Confirm: the hall is reserved and the invoice issued together. Record the advance and track the balance." },
];

/** Plans are sized to the business; prices are given after a demo. */
export const PLANS = [
  {
    id: "single", name: "Single venue", for: "One venue with a few halls",
    points: ["Up to 1 branch", "Bookings, enquiries and quotations", "Invoices with GST and payments", "Dashboard and reports", "Team logins with roles"],
  },
  {
    id: "growth", name: "Multi-branch", for: "Growing businesses with several venues", featured: true,
    points: ["Several branches and venues", "Everything in Single venue", "Combined halls and custom hours", "AI business assistant", "Branch-wise reports"],
  },
  {
    id: "enterprise", name: "Enterprise", for: "Groups, hotels and convention centres",
    points: ["Unlimited branches and halls", "Everything in Multi-branch", "Help moving your existing bookings", "Training for your team", "Priority support"],
  },
] as const;

export const FAQS = [
  { q: "How much does it cost?", a: "It depends on how many branches and halls you run. Book a demo and we will show you the product with your own halls and send a price that fits your business." },
  { q: "Do I need to install anything?", a: "No. It runs in the browser on a computer, tablet or phone. Your team signs in with their mobile number and password." },
  { q: "Can it stop two people booking the same hall?", a: "Yes. Each booking is checked and locked at the moment it is confirmed, so the same hall can never be sold twice for overlapping times, even if two staff confirm at the same second." },
  { q: "We are not registered for GST. Can we still use it?", a: "Yes. Tax is a setting. Switch it off and invoices are issued without tax; switch it on later and GST is added from then on." },
  { q: "Can I book a hall for just a few hours?", a: "Yes. Use your named slots or any start and end time. Set hour-band prices per hall, such as up to 4 hours, and each booking is charged the best price that covers it." },
  { q: "Is our data private?", a: "Each business's data is kept separate and protected in the database itself, and every staff member sees only what their role allows." },
  { q: "Can you move our existing bookings across?", a: "Yes. Tell us how you keep them today (a register, Excel or another system) and we will help you bring upcoming bookings in." },
];
