/**
 * Blog posts for the public website. To add a post, add an entry to POSTS (newest first).
 * Body blocks: "p" paragraph, "h2" heading, "ul" bullet list, "quote" pull quote.
 */
export type Block = { type: "p" | "h2" | "quote"; text: string } | { type: "ul"; items: string[] };
export type Post = {
  slug: string; title: string; excerpt: string; date: string; readMinutes: number;
  category: string; author: string; body: Block[];
};

export const POSTS: Post[] = [
  {
    slug: "stop-double-booking-your-banquet-hall",
    title: "How to stop double-booking your banquet hall for good",
    excerpt: "A double booking costs you a customer, a refund and your reputation. Here is why it still happens in well-run halls, and how to make it impossible.",
    date: "2026-12-22", readMinutes: 5, category: "Operations", author: "Getrevvenue team",
    body: [
      { type: "p", text: "Ask any hall owner about their worst day and many will tell the same story: two families arrive for the same muhurtham, both holding a receipt. Somebody took an advance without checking the register, or checked it while a colleague was writing in it." },
      { type: "p", text: "Double bookings rarely come from carelessness alone. They come from a system that allows them. If two people can look at the same date at the same moment and both see it free, sooner or later both will sell it." },
      { type: "h2", text: "Why the register and the spreadsheet both fail" },
      { type: "ul", items: [
        "There is more than one copy. The office register, the manager's diary and the WhatsApp group are all \"the calendar\", and they drift apart.",
        "Checking and booking are two separate steps. The date is free when you look and taken by the time you write.",
        "Slots overlap in ways a grid does not show. A 4-hour evening reception and a full-day wedding can clash even when they sit in different columns.",
        "Combined halls hide clashes. If the main hall and the mini hall can be opened up into one, booking either must block the combined hall too.",
      ] },
      { type: "h2", text: "Make checking and booking a single step" },
      { type: "p", text: "The fix is to make it impossible to confirm a booking without the check happening at the same moment, in one place everyone uses. That is what booking software should do for you: the availability check and the reservation happen together, so if two staff press Confirm at the same second, exactly one succeeds and the other is told the hall has just gone." },
      { type: "quote", text: "If two people can see the same date free at the same moment, sooner or later both will sell it." },
      { type: "h2", text: "Hold dates instead of pencilling them in" },
      { type: "p", text: "Customers often need a day or two to decide. A pencilled-in name in the register blocks the date forever, or gets ignored. A proper hold reserves the hall for a set time, shows clearly as a hold rather than a booking, and lapses on its own if the customer does not come back." },
      { type: "h2", text: "Leave time between events" },
      { type: "p", text: "A booking that ends at 4 pm does not mean the hall is ready at 4 pm. Set a cleaning and setup buffer once, and every booking keeps that gap after it automatically, so nobody sells the hall for 4:30." },
      { type: "h2", text: "A quick checklist" },
      { type: "ul", items: [
        "One calendar that every branch and every salesperson uses.",
        "Availability checked at the moment of confirmation, not before.",
        "Holds that expire on their own.",
        "Combined halls linked to the halls inside them.",
        "A buffer between events for cleaning and setup.",
      ] },
    ],
  },
  {
    slug: "pricing-halls-by-the-hour",
    title: "Half-day, full-day or by the hour? Pricing your hall for every kind of event",
    excerpt: "Weddings still want the whole day, but birthdays, engagements and corporate meetings want four hours. Here is how to price for both without losing money.",
    date: "2026-12-15", readMinutes: 6, category: "Revenue", author: "Getrevvenue team",
    body: [
      { type: "p", text: "Most halls were priced for weddings: a morning slot, an evening slot and a full day. That still works for the big events. But more and more enquiries are for something smaller: a first birthday, an engagement, a retirement function, a company town hall. They want three or four hours, not nine." },
      { type: "p", text: "If the only answer is the half-day price, many of those customers walk away. If you quote a discount on the phone, every salesperson quotes a different one." },
      { type: "h2", text: "Use hour bands" },
      { type: "p", text: "An hour band is a simple rule: up to 2 hours costs this much, up to 4 hours costs that much. Combine them with your half-day and full-day prices and every booking length has a clear price." },
      { type: "ul", items: [
        "Up to 2 hours: for meetings and small functions.",
        "Up to 4 hours: for birthdays, engagements and receptions.",
        "Half day (for example up to 6 hours): your existing morning or evening price.",
        "Full day: your existing full-day price.",
      ] },
      { type: "p", text: "Then charge each booking the cheapest option that covers its length. A 3-hour party pays the 4-hour band; a 7-hour event pays the full day. Customers see a fair price, and your team never has to work it out." },
      { type: "h2", text: "Protect your prime dates" },
      { type: "p", text: "Short bookings fill weekday gaps. They should not block a full-day wedding on an auspicious Sunday. Keep your named slots for peak dates and offer custom hours where the calendar has room, and keep a cleaning buffer after every event so a short booking does not squeeze the next one." },
      { type: "h2", text: "Sell combined halls as their own product" },
      { type: "p", text: "If two halls can be opened into one, give the combined hall its own name, capacity and price. It is usually worth more than the two halls sold separately, because it is the only option for the largest events." },
      { type: "quote", text: "Charge each booking the cheapest option that covers its length. Customers see a fair price, and your team never has to work it out." },
      { type: "h2", text: "Quote consistently" },
      { type: "p", text: "Whatever your prices, the biggest win is that everyone quotes the same one. Put the rules in the system, let it calculate the price and the tax, and let the team spend their time on the customer instead of the calculator." },
    ],
  },
  {
    slug: "from-enquiry-to-booking-follow-up",
    title: "From enquiry to booking: a follow-up routine that converts",
    excerpt: "Most venue enquiries are lost to silence, not to a competitor. A simple routine for answering fast and following up until the customer decides.",
    date: "2026-12-08", readMinutes: 5, category: "Sales", author: "Getrevvenue team",
    body: [
      { type: "p", text: "Families planning a wedding call five or six venues. The hall that answers first, with a clear price and an available date, is the one they visit first. And the one that follows up politely is usually the one they book." },
      { type: "h2", text: "Answer within the hour" },
      { type: "p", text: "Speed matters more than polish. Within an hour, reply with three things: whether the date is free, the price for their event, and an invitation to visit. If the date is taken, offer the nearest free dates or another hall." },
      { type: "h2", text: "Capture every enquiry, wherever it arrives" },
      { type: "p", text: "Enquiries arrive by phone, WhatsApp, Instagram and walk-ins. Write every one down in the same place with the mobile number, date, guest count and budget. If the customer has enquired before, you should see it straight away." },
      { type: "h2", text: "A follow-up rhythm" },
      { type: "ul", items: [
        "Day 0: reply with availability and price, invite them to visit.",
        "Day 1: send the quotation in writing.",
        "Day 3: a short check-in. Offer to hold the date for a day or two.",
        "Day 7: a final note before you release the hold.",
      ] },
      { type: "p", text: "Write down what was said after every call or visit. When the customer calls back two weeks later, whoever answers should know the whole story." },
      { type: "h2", text: "Know which enquiries to call first" },
      { type: "p", text: "Not every enquiry is equal. A near date, a clear budget and a confirmed guest count mean a customer who is ready to book. Look at those first each morning, and do not let them wait behind enquiries that are still months away." },
      { type: "quote", text: "Most venue enquiries are lost to silence, not to a competitor." },
      { type: "h2", text: "Measure it" },
      { type: "p", text: "Track how many enquiries you get each month, how many turn into bookings, and where they came from. Within a few months you will know which source sends real customers and which salesperson needs help." },
    ],
  },
];

export const postBySlug = (slug: string) => POSTS.find((p) => p.slug === slug);
