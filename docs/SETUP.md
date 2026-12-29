# Getrevvenue

**Get more Revenue from your Venue.** AI-powered hall and venue management SaaS.

A multi-tenant SaaS for marriage halls, banquet halls, convention centres, party halls and event venues. Each business runs its branches, venues, halls, customers, enquiries, leads, quotations, bookings, invoices and payments, and gets an AI business assistant that only sees that business's data.

**Stack:** Next.js 16 (App Router, Cache Components), TypeScript, Tailwind CSS v4, shadcn/ui (Base UI), Supabase (Postgres, Auth, Row Level Security), Anthropic API (Claude Opus 5.5), Recharts.

---

## 1. Setup (local)

Prerequisites: Node.js 22+, Docker Desktop (for the local Supabase stack).

```bash
npm install
npx supabase start            # starts Postgres, Auth and the API in Docker
cp .env.example .env.local    # then fill it in (see section 2)
npm run db:reset              # applies migrations and loads demo data
npm run dev                   # http://localhost:3000
```

`npx supabase status` prints the local URL, anon key and service role key for `.env.local`.

Useful scripts:

| Script | What it does |
| --- | --- |
| `npm run db:reset` | Recreates the local database from the migrations and seeds the demo data |
| `npm run db:seed` | Seeds again without resetting. Refuses non-local databases unless `ALLOW_REMOTE_SEED=1` |
| `npm run verify` | Runs 46 security and integrity checks against the running database (tenant isolation, role limits, double booking under concurrency, overpayment and so on) |
| `npm run typecheck` / `npm run lint` / `npm run build` | Static checks and the production build |

**Demo business.** `npx tsx scripts/seed-demo.ts` adds "Orchid Celebrations (Demo)" (2 branches, 5 halls, 26 customers, leads, enquiries, quotations, past and upcoming bookings with invoices and payments) to any database without touching other businesses. Logins are mobile numbers 9000000001 (owner), …02 (branch manager), …03 (sales), …04 (accounts), all with password `Demo@12345`. `--remove` deletes it again. The business is flagged `is_demo` (migration 17): AI features are hidden and refused, and password and team changes are blocked, so visitors sharing the login can't lock each other out. The sign-in page shows the demo owner login. For the live database put the live Supabase settings in a file, then run with `DEMO_ENV_FILE=<file> ALLOW_REMOTE_SEED=1`.

## 2. Environment variables

The template is `.env.example`:

| Variable | Where it is used | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser and server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser and server | Public anon key; all access is governed by RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only | Used only to create a login when an admin adds a new team member, and by the seed script. Never sent to the browser |
| `ANTHROPIC_API_KEY` | Server only | AI features show a "not configured" message when it is missing. The key never reaches the browser; every AI call goes through `/api/ai/*` |
| `ANTHROPIC_MODEL` | Server only | Defaults to `claude-opus-5-5` |

**AI provider.** `AI_PROVIDER=anthropic` (default) uses Claude through `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL`. `AI_PROVIDER=openrouter` sends every AI feature to OpenRouter instead, using `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` (must accept images for paper-order photos; `particle-ai/particle-1:free` was tested on a real order) and optional `OPENROUTER_FALLBACK_MODEL`. Free OpenRouter models have small daily limits (about 50 requests a day without credit), can be busy or down, and may be run by providers that log prompts (`src/lib/ai/openrouter.ts`).

## 3. Database migrations

`supabase/migrations/`:

1. `20261223000001_core_schema.sql`: every table (tenants, organizations, branches, venues, halls, users, tenant_memberships, roles, customers, leads, enquiries, lead_activities, quotations, quotation_items, bookings, booking_halls, booking_holds, invoices, invoice_items, payments, ai_conversations, ai_messages, audit_logs), with `tenant_id`, composite foreign keys that keep child rows inside their tenant, indexes and timestamps. Double booking is impossible at the database level: `booking_halls` has a GiST exclusion constraint on hall, date and slot range, so a full-day booking conflicts with morning and evening bookings.
2. `20261223000002_security_and_rpc.sql`: RLS (enabled and forced) on every table, role-based write policies, audit triggers, and the transactional RPCs: `check_hall_availability`, `place_hold`, `save_quotation`, `confirm_booking` (advisory locks, availability recheck, booking plus invoice in one transaction), `cancel_booking`, `record_payment` (row lock, no overpayment), `dashboard_metrics`, `platform_overview`.
3. `20261223000003_team_lookup.sql`: lets owners and admins find an existing user by email when adding a team member (superseded by the mobile lookup below).
4. `20261223000004_explicit_grants.sql`: grants table access to signed-in users and the server role explicitly (newer hosted Supabase projects don't do this automatically). Anonymous visitors get no table access; RLS still decides which rows each user sees.
5. `20261223000005_allow_tenant_deletion.sql`: lets a whole business or user be deleted (the "keep one owner" rule and audit log step aside during the cascade).
6. `20261228000001_mobile_login.sql`: sign-in by mobile number. Normalises `users.phone` to E.164 and makes it unique, normalises it in the new-user trigger, and adds `find_user_id_by_phone` for adding team members.
7. `20261228000002_superadmin_creates_tenants.sql`: no self sign-up. `create_tenant` now takes the owner and only a platform super admin may call it; adds `platform_find_user_by_phone`.
8. `20261229000001_combined_halls.sql`: combined halls. `halls.is_combined` and `hall_components` describe a hall made of two or more halls of one venue (e.g. a removable partition). Bookings are written only against physical halls: `confirm_booking` expands a combined hall into one `booking_halls` row per component, tagged with `sold_as_hall_id`, so the exclusion constraint still rules out double booking. `check_hall_availability` marks a combined hall unavailable when any of its halls is booked or held (and the other way round), `place_hold` locks every physical hall involved, `save_combined_hall` creates and edits combinations, and `dashboard_metrics` counts utilisation over physical halls only.
9. `20261229000002_custom_slot.sql`: adds the `custom` value to `event_slot` (its own migration, because a new enum value can't be used in the transaction that adds it).
10. `20261229000003_time_slots_and_hourly_pricing.sql`: bookings for any hours. Every booking, hall reservation and hold now has a time range (`start_min`/`end_min`, minutes from midnight), and the double-booking exclusion constraint works on `[start, end + buffer)`. Adds `time_slots` (named slots per business; Morning, Evening and Full day stay as built-ins with editable times), `halls.price_bands` (hour bands), tenant settings `booking_buffer_minutes` and `half_day_hours`, `hall_price()` (cheapest of hour bands, half-day and full-day price that covers the length), `check_hall_availability_at()`, `save_time_slots()`, and a `confirm_booking` that accepts a named slot, any start and end time, or a legacy slot.
11. `20261229000004_optional_tax.sql`: `tenants.tax_enabled`. With tax switched off, `compute_tax()` returns no tax lines and the price is charged as-is; the components are kept for when it is switched back on. Businesses with no tax components start switched off.
12. `20261229000005_demo_requests.sql`: `demo_requests` for the website's Book a demo form. Visitors can only submit through `submit_demo_request()` (validated; at most 3 a day per mobile number and 60 an hour site-wide); only the platform super admin can read and update them.
13. `20261229000006_password_resets.sql`: forgot password without email or SMS. `password_reset_requests` (submitted signed-out through `request_password_reset()`, which never reveals whether a number has an account and is rate-limited: 3 a day per number, 100 an hour site-wide) and `can_reset_password()`: the platform super admin can reset anyone; a business owner any member of their business; a business admin any member except owners. The app changes the password with the service role only after that check.
14. `20261229000007_booking_details.sql`: booking details captured at booking time: `bookings.referred_by`, `food_service` (`buffet` or `dine`), `ac_charge` and `eb_charge`. AC and EB charges become their own invoice lines, so discount and tax apply to them. `confirm_booking` also takes the hours the hall is needed (`start_min`/`end_min`) together with a named slot: those hours are reserved, and the slot still decides the price basis.
15. `20261229000008_platform_edit_business.sql`: `platform_business()` and `platform_update_business()` let the platform admin read and edit a business (name, legal name, tax registration no., currency while it has no invoices, timezone, locale, plan). Owner name and mobile are edited from `/admin` too (server action with the service role after a super admin check); a new mobile moves the owner's internal login address and keeps their password.
16. `20261229000009_alt_mobile_and_order_photos.sql`: `customers.alt_mobile` (searched along with the main mobile) and `bookings.order_photo_path`, the photo of the paper order a booking was made from. Photos live in the private Storage bucket `booking-photos` under `<tenant id>/...`, with no Storage policies: only the server (service role) reads and writes it after checking the user's business and role, and pages show short-lived signed links. `confirm_booking` checks the path belongs to the business.

Every RPC takes the tenant id and verifies the signed-in user's membership and role inside the database. A tenant id sent by the browser is never trusted on its own.

## 4. Demo logins

**Platform admin:** go to `/admin` (it has its own sign-in page at `/admin/login`). The local seed creates username `admin` with a starter password (see `scripts/seed.ts`); change it on any shared or live database. The venue app no longer links to it.

Password for every other account: **`Demo@12345`** (on the login page in development you can also click an account to fill it in).

| Email | Role |
| --- | --- |
| superadmin@getrevvenue.test | Super Admin (mobile login; can also open `/admin`) |
| owner@royalorchid.test | Business Owner, Royal Orchid Celebrations (INR, GST, 2 branches, 5 halls) |
| admin@royalorchid.test | Business Admin |
| manager@royalorchid.test | Branch Manager |
| salesmanager@royalorchid.test | Sales Manager |
| sales@royalorchid.test | Sales Executive |
| accounts@royalorchid.test | Accountant |
| staff@royalorchid.test | Staff (read-only) |
| owner@sapphire.test | Business Owner, Sapphire Events Dubai (AED, VAT 5%), a second tenant for isolation testing |

**The core workflow** (as `sales@royalorchid.test`): **New enquiry** in the top bar (or **Availability**) → pick a date and slot → enter a mobile number (an existing customer is found automatically; otherwise add Name, Mobile and Address) → choose branch and hall → save. On the enquiry, optionally **Hold hall** or **Create quotation**, then **Confirm booking & invoice**, which reserves the hall and issues the tax invoice in one transaction. Then sign in as `accounts@royalorchid.test`, open the invoice and **Record payment**. The dashboard updates.

## 5. Features completed

- **Multi-tenancy and security:** tenant isolation enforced by Postgres RLS on every table. Eight roles: Super Admin plus Owner, Admin, Branch Manager, Sales Manager, Sales Executive, Accountant and Staff, with permissions enforced in the database and mirrored in the UI. A user can belong to several businesses and switch between them. The platform admin can suspend a tenant, which cuts off its access. Changes are recorded in the audit log.
- **Auth and onboarding:** no self sign-up. Users sign in with mobile number and password. The platform super admin creates each business and its owner (SaaS Admin → New business); the owner then gets a short wizard (first branch → venue and hall) and adds the rest of the team under Settings → Users.
- **Passwords:** everyone can change their own password (profile menu → Change password; on `/admin`, Change password in the header). **Forgot password?** on the sign-in page sends a request to the owner and admins of the person's business (Settings → Users) and to the platform admin (`/admin`), who set a temporary password after checking it's really them. Owners and admins can also reset a team member's password from the member's edit dialog.
- **Setup:** branches, venues and halls (capacities, full-day and half-day pricing, amenities). **Combined halls** (Halls → Combine halls): sell two or more halls of a venue as one, with its own name, capacity and price. Booking it reserves all its halls; it is unavailable whenever one of them is booked or held.
- **Customer CRM:** search, profiles with enquiries, quotations, bookings, invoices and payments.
- **Enquiries:** create from availability, AI paste-to-fill from a WhatsApp or email message, status tracking, holds.
- **Lead pipeline:** kanban by stage, activities (calls, visits, notes), AI insight, AI follow-up drafts, AI prioritisation.
- **Quotations:** builder with hall and service lines, discount, live tax preview, AI suggestion, printable quote, accept and book.
- **Booking from a paper order:** on New booking, **Take photo** or **Upload image**. Claude reads the order (day-first dates, "6 pm to 11.30 pm", "Rs 15,000/-", "1.5 lakh", Tamil month names), fills in the form, matches the hall to the business's halls, checks availability and lists anything it couldn't read clearly under "Check these against the paper". Nothing is saved until the manager confirms. The photo is kept with the booking (`src/lib/ai/booking-photo.ts`, `/api/ai/booking-photo`).
- **Direct booking** (New booking): pick a date, a named time slot or any start and end time, one or more halls with live availability and price for that time, and the customer by mobile number; confirming reserves the halls and issues the invoice in one step, with no enquiry needed. A per-business buffer keeps a gap after every booking for cleaning and setup.
- **Time slots and pricing:** Settings → Time slots defines the named slots and whether each is charged the half-day price, the full-day price or by hours. Each hall can have hour bands (e.g. up to 4 hours ₹25,000); a booking for any hours is charged the cheapest band, half-day or full-day price that covers it.
- **Bookings:** month calendar and a hall-by-day view showing bookings and active holds (a combined booking shows once under its combined name; when a hall is filtered, bookings of the halls it shares space with show as "Blocked"), booking details, cancellation with reason. Double booking is prevented by advisory locks plus the exclusion constraint, and was tested under concurrent requests.
- **Invoices and payments:** an invoice is generated on booking confirmation, with configurable tax (CGST+SGST, IGST, VAT, or switched off per business for those not registered; inclusive or exclusive pricing). Invoices without tax print as "Invoice" rather than "Tax invoice". Partial payments, balance enforcement, printable tax invoice, payments ledger.
- **Dashboard and reports:** KPIs, revenue (collected vs invoiced), utilisation, conversion, upcoming events, and reports by branch, hall, payment method, event type and lead source over any date range.
- **AI Business Assistant:** chat that answers questions from live tenant data through read-only tools scoped to the signed-in user's tenant. It drafts quotations that are saved only when a person clicks **Approve**, and approval can't be applied twice. Also: AI business summary on the dashboard, enquiry extraction, lead summaries, follow-up messages, prioritisation and quotation suggestions.
- **Localisation:** INR by default; currency, timezone, number and date format, and tax components configurable per business. Dates are computed in the business's timezone.
- **Public website:** home (`/`), Features, Pricing (plans without prices; every plan leads to the demo form), Blog (`/blog`, posts in `src/content/blog.ts`) and Book a demo (`/demo`), with sitemap and robots. Signed-out visitors see the website; signed-in users going to `/` land on the dashboard. Demo requests appear on SaaS Admin → Demo requests. Website copy, features, plans and FAQs are in `src/lib/marketing.ts`. Set `NEXT_PUBLIC_SITE_URL` when the site moves to its own domain.
- **UI:** sidebar with business and branch switchers, tables with search, filters and pagination, charts, dialogs and drawers, and loading, empty and error states.

## 6. Features not completed (known gaps)

- **Branch-level data restriction:** a membership can carry a branch scope, and every screen can be filtered by branch, but RLS enforces isolation per tenant, not per branch. A branch manager can still switch to "All branches".
- **Sending messages:** AI follow-ups and quotations are drafted for copy and paste; there is no email, SMS or WhatsApp integration.
- **PDF files:** quotations and invoices are print-ready pages (browser "Save as PDF"); there is no server-side PDF generation.
- **Team invitations by email, password reset and change-password screens:** admins add members with a temporary password.
- **SaaS subscription billing:** tenants have a `plan` field but no billing or plan limits. The `organizations` table exists but has no UI.
- **Refund workflow:** cancelling a booking voids unpaid invoices; refunds of paid amounts are not tracked.
- **Editing confirmed bookings** (changing date or hall): cancel and rebook instead.
- **Tests:** `npm run verify` covers the database security and integrity rules; there are no browser end-to-end tests.

## 7. Deployment (Vercel + Supabase)

**Live:** https://getrevvenue.vercel.app (Vercel project `getrevvenue`, Supabase project `getrevvenue`, ref `rjnsvonbqzimyciwlpbn`, eu-west-1). To ship a change: `npx supabase db push --remote` for new migrations, then `npx vercel deploy --prod` from this folder. Users sign in with their mobile number and password (see `20261228000001_mobile_login.sql` and `src/lib/phone.ts`); no email or SMS is sent.

1. **Create a Supabase project** at supabase.com, then link it and push the migrations:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   ```
2. In the Supabase dashboard, under **Authentication → URL configuration**, set the Site URL to your production domain. Keep the Email provider enabled: mobile accounts use an internal placeholder email (`…@mobile.getrevvenue.invalid`) behind the scenes.
3. **Create the Vercel project** from this folder (`vercel` CLI or Git import). Set the environment variables from section 2 for Production (and Preview if wanted): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`.
4. Deploy. The build command is `next build`.
5. **Don't seed production.** Businesses are created by a platform super admin from `/admin`. To make someone a platform super admin, run this in the Supabase SQL editor:
   `update public.users set is_super_admin = true where phone = '+91XXXXXXXXXX';`
6. Optional: run `npm run verify` against a staging project (with `NEXT_PUBLIC_SUPABASE_URL` and keys pointing at staging, after seeding it with `ALLOW_REMOTE_SEED=1`) to confirm the security rules there.
