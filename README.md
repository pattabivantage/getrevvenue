# Getrevvenue

**Live:** https://getrevvenue.vercel.app

Getrevvenue is a hall and venue management system for marriage halls, banquet halls and event venues. One login can run several businesses. Each business is organised as Business → Branch → Venue → Hall.

What it does:

- **Enquiries and leads:** capture enquiries, check hall availability by date and time slot, and track leads through a sales pipeline with follow-ups.
- **Quotations and bookings:** build quotations, confirm bookings with custom hours, multiple halls, number of pax, buffet or dine, referral, discount, and AC and EB charges.
- **Paper orders:** take a photo of a handwritten booking order and the AI fills in the booking form for you to check.
- **Invoices and payments:** GST or VAT invoices, advances and part payments, and outstanding amounts.
- **Dashboard:** revenue, hall use, conversion and upcoming events, plus an AI summary and AI assistant.
- **Team and roles:** owner, admin, branch manager, sales, accounts and staff, each seeing only what they should. Staff sign in with a mobile number.
- **Platform admin:** a separate `/admin` area to create and manage businesses.

**Try it:** sign in at the live link with mobile `9000000001` and password `Demo@12345`. The demo business has sample data, and its AI features are turned off.

Built with Next.js, TypeScript, Tailwind, Supabase (Postgres, Auth, Storage) and Claude or OpenRouter for the AI features. It's hosted on Vercel.

Setup, environment variables and database migrations are in [docs/SETUP.md](docs/SETUP.md).
