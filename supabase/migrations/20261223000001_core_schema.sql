-- =====================================================================
-- Getrevvenue: multi-tenant hall management schema
-- Every tenant-owned table carries tenant_id and is protected by RLS.
-- =====================================================================

create extension if not exists btree_gist;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------
create type public.event_slot as enum ('morning', 'evening', 'full_day');
create type public.lead_status as enum ('new', 'contacted', 'qualified', 'proposal', 'negotiation', 'won', 'lost');
create type public.enquiry_status as enum ('open', 'quoted', 'converted', 'lost', 'cancelled');
create type public.quotation_status as enum ('draft', 'sent', 'accepted', 'rejected', 'expired');
create type public.booking_status as enum ('tentative', 'confirmed', 'completed', 'cancelled');
create type public.invoice_status as enum ('draft', 'issued', 'partially_paid', 'paid', 'void');
create type public.payment_method as enum ('cash', 'upi', 'card', 'bank_transfer', 'cheque', 'other');
create type public.hold_status as enum ('active', 'released', 'converted', 'expired');
create type public.membership_status as enum ('active', 'invited', 'suspended');

-- Slot -> range so that full_day overlaps both morning and evening.
create or replace function public.slot_range(s public.event_slot)
returns int4range language sql immutable parallel safe as $$
  select case s
    when 'morning'  then int4range(0, 1)
    when 'evening'  then int4range(1, 2)
    when 'full_day' then int4range(0, 2)
  end
$$;

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Platform-level tables
-- ---------------------------------------------------------------------
create table public.roles (
  key         text primary key,
  name        text not null,
  scope       text not null check (scope in ('platform', 'tenant')),
  rank        int  not null,           -- lower = more privileged
  description text
);

insert into public.roles (key, name, scope, rank, description) values
  ('super_admin',     'Super Admin',     'platform', 0, 'Operates the SaaS platform across all tenants'),
  ('business_owner',  'Business Owner',  'tenant',   1, 'Owns the business account; full access'),
  ('business_admin',  'Business Admin',  'tenant',   2, 'Administers settings, users and all modules'),
  ('branch_manager',  'Branch Manager',  'tenant',   3, 'Runs a branch: bookings, halls, billing'),
  ('sales_manager',   'Sales Manager',   'tenant',   4, 'Leads the sales team and pipeline'),
  ('sales_executive', 'Sales Executive', 'tenant',   5, 'Handles enquiries, customers and quotations'),
  ('accountant',      'Accountant',      'tenant',   6, 'Invoices, payments and financial reports'),
  ('staff',           'Staff',           'tenant',   7, 'Read-only operational access');

-- Mirror of auth.users with app profile data.
create table public.users (
  id             uuid primary key references auth.users (id) on delete cascade,
  email          text not null,
  full_name      text,
  phone          text,
  is_super_admin boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index users_email_key on public.users (lower(email));

create table public.tenants (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null check (length(trim(name)) between 2 and 120),
  slug                  text not null unique,
  currency              text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  timezone              text not null default 'Asia/Kolkata',
  locale                text not null default 'en-IN',
  date_format           text not null default 'dd MMM yyyy',
  tax_label             text not null default 'GST',
  tax_registration_no   text,
  -- e.g. [{"name":"CGST","rate":9},{"name":"SGST","rate":9}] or [{"name":"VAT","rate":5}]
  tax_components        jsonb not null default '[{"name":"CGST","rate":9},{"name":"SGST","rate":9}]'::jsonb,
  prices_include_tax    boolean not null default false,
  invoice_prefix        text not null default 'INV',
  quotation_prefix      text not null default 'QT',
  booking_prefix        text not null default 'BK',
  hold_minutes          int  not null default 120 check (hold_minutes between 5 and 10080),
  plan                  text not null default 'trial',
  status                text not null default 'active' check (status in ('active', 'suspended')),
  onboarding_completed  boolean not null default false,
  created_by            uuid references public.users (id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create table public.tenant_memberships (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  user_id     uuid not null references public.users (id) on delete cascade,
  role_key    text not null references public.roles (key),
  branch_id   uuid,                                  -- optional branch scope (FK added below)
  status      public.membership_status not null default 'active',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (tenant_id, user_id),
  constraint membership_tenant_role check (role_key <> 'super_admin')
);
create index on public.tenant_memberships (user_id);

-- Per-tenant document counters (gapless enough for an MVP; row-locked).
create table public.tenant_counters (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  kind      text not null,
  value     bigint not null default 0,
  primary key (tenant_id, kind)
);

-- ---------------------------------------------------------------------
-- Business structure
-- ---------------------------------------------------------------------
create table public.organizations (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants (id) on delete cascade,
  legal_name    text not null,
  tax_id        text,
  address       text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (tenant_id, id)
);

create table public.branches (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references public.tenants (id) on delete cascade,
  organization_id uuid,
  name            text not null check (length(trim(name)) >= 2),
  code            text,
  city            text,
  state           text,
  country         text default 'India',
  address         text,
  phone           text,
  email           text,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, name),
  foreign key (tenant_id, organization_id) references public.organizations (tenant_id, id)
);

alter table public.tenant_memberships
  add constraint tenant_memberships_branch_fk
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id);

create table public.venues (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  branch_id   uuid not null,
  name        text not null check (length(trim(name)) >= 2),
  venue_type  text not null default 'banquet' check (venue_type in
                ('marriage_hall','wedding_venue','convention_centre','banquet_hall','function_hall','party_hall','event_space','banquet')),
  address     text,
  description text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id) on delete cascade
);
create index on public.venues (tenant_id, branch_id);

create table public.halls (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null references public.tenants (id) on delete cascade,
  venue_id           uuid not null,
  branch_id          uuid not null,
  name               text not null check (length(trim(name)) >= 2),
  hall_type          text not null default 'banquet',
  capacity_seated    int  not null default 0 check (capacity_seated >= 0),
  capacity_floating  int  not null default 0 check (capacity_floating >= 0),
  price_full_day     numeric(12,2) not null default 0 check (price_full_day >= 0),
  price_half_day     numeric(12,2) not null default 0 check (price_half_day >= 0),
  amenities          text[] not null default '{}',
  is_active          boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, venue_id)  references public.venues (tenant_id, id) on delete cascade,
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id) on delete cascade
);
create index on public.halls (tenant_id, branch_id);

-- Keep halls.branch_id consistent with their venue.
create or replace function public.halls_sync_branch()
returns trigger language plpgsql as $$
begin
  select v.branch_id into new.branch_id from public.venues v
   where v.id = new.venue_id and v.tenant_id = new.tenant_id;
  if new.branch_id is null then
    raise exception 'Venue not found for this tenant';
  end if;
  return new;
end $$;
create trigger halls_sync_branch before insert or update of venue_id on public.halls
  for each row execute function public.halls_sync_branch();

-- ---------------------------------------------------------------------
-- CRM
-- ---------------------------------------------------------------------
create table public.customers (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  full_name   text not null check (length(trim(full_name)) >= 2),
  mobile      text not null check (mobile ~ '^\+?[0-9 ()-]{7,20}$'),
  email       text,
  address     text not null default '',
  city        text,
  notes       text,
  created_by  uuid references public.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, mobile)
);
create index customers_search on public.customers (tenant_id, lower(full_name));

create table public.leads (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants (id) on delete cascade,
  customer_id      uuid not null,
  branch_id        uuid,
  title            text not null,
  source           text not null default 'walk_in' check (source in ('walk_in','phone','website','whatsapp','referral','instagram','facebook','other')),
  status           public.lead_status not null default 'new',
  priority         text not null default 'medium' check (priority in ('low','medium','high')),
  event_type       text,
  event_date       date,
  guest_count      int check (guest_count is null or guest_count >= 0),
  estimated_value  numeric(12,2) check (estimated_value is null or estimated_value >= 0),
  assigned_to      uuid references public.users (id),
  next_follow_up   date,
  ai_summary       text,
  ai_score         int check (ai_score between 0 and 100),
  lost_reason      text,
  created_by       uuid references public.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, customer_id) references public.customers (tenant_id, id) on delete cascade,
  foreign key (tenant_id, branch_id)   references public.branches (tenant_id, id)
);
create index on public.leads (tenant_id, status);

create table public.enquiries (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants (id) on delete cascade,
  customer_id   uuid not null,
  lead_id       uuid,
  branch_id     uuid not null,
  hall_id       uuid not null,
  event_date    date not null,
  slot          public.event_slot not null default 'full_day',
  event_type    text not null default 'Wedding',
  guest_count   int check (guest_count is null or guest_count >= 0),
  budget        numeric(12,2) check (budget is null or budget >= 0),
  message       text,
  status        public.enquiry_status not null default 'open',
  assigned_to   uuid references public.users (id),
  ai_extracted  jsonb,
  created_by    uuid references public.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, customer_id) references public.customers (tenant_id, id) on delete cascade,
  foreign key (tenant_id, lead_id)     references public.leads (tenant_id, id) on delete set null (lead_id),
  foreign key (tenant_id, branch_id)   references public.branches (tenant_id, id),
  foreign key (tenant_id, hall_id)     references public.halls (tenant_id, id)
);
create index on public.enquiries (tenant_id, event_date);
create index on public.enquiries (tenant_id, status);

-- Enquiry's branch must be the hall's branch.
create or replace function public.enquiries_check_branch()
returns trigger language plpgsql as $$
declare hb uuid;
begin
  select branch_id into hb from public.halls where id = new.hall_id and tenant_id = new.tenant_id;
  if hb is null then raise exception 'Hall not found for this tenant'; end if;
  if hb <> new.branch_id then raise exception 'Selected hall does not belong to the selected branch'; end if;
  return new;
end $$;
create trigger enquiries_check_branch before insert or update of hall_id, branch_id on public.enquiries
  for each row execute function public.enquiries_check_branch();

create table public.lead_activities (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  lead_id     uuid not null,
  type        text not null check (type in ('note','call','whatsapp','email','meeting','status_change','ai')),
  content     text not null,
  created_by  uuid references public.users (id),
  created_at  timestamptz not null default now(),
  foreign key (tenant_id, lead_id) references public.leads (tenant_id, id) on delete cascade
);
create index on public.lead_activities (tenant_id, lead_id, created_at desc);

-- ---------------------------------------------------------------------
-- Quotations
-- ---------------------------------------------------------------------
create table public.quotations (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants (id) on delete cascade,
  quote_number   text not null,
  customer_id    uuid not null,
  enquiry_id     uuid,
  lead_id        uuid,
  branch_id      uuid not null,
  event_date     date,
  slot           public.event_slot,
  status         public.quotation_status not null default 'draft',
  subtotal       numeric(12,2) not null default 0,
  discount       numeric(12,2) not null default 0 check (discount >= 0),
  tax_amount     numeric(12,2) not null default 0,
  tax_breakdown  jsonb not null default '[]'::jsonb,
  total          numeric(12,2) not null default 0,
  currency       text not null,
  valid_until    date,
  notes          text,
  ai_generated   boolean not null default false,
  approved_by    uuid references public.users (id),
  approved_at    timestamptz,
  created_by     uuid references public.users (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, quote_number),
  foreign key (tenant_id, customer_id) references public.customers (tenant_id, id),
  foreign key (tenant_id, enquiry_id)  references public.enquiries (tenant_id, id) on delete set null (enquiry_id),
  foreign key (tenant_id, lead_id)     references public.leads (tenant_id, id) on delete set null (lead_id),
  foreign key (tenant_id, branch_id)   references public.branches (tenant_id, id)
);
create index on public.quotations (tenant_id, status);

create table public.quotation_items (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants (id) on delete cascade,
  quotation_id  uuid not null,
  hall_id       uuid,
  description   text not null,
  quantity      numeric(10,2) not null default 1 check (quantity > 0),
  unit_price    numeric(12,2) not null check (unit_price >= 0),
  amount        numeric(12,2) generated always as (round(quantity * unit_price, 2)) stored,
  sort_order    int not null default 0,
  foreign key (tenant_id, quotation_id) references public.quotations (tenant_id, id) on delete cascade,
  foreign key (tenant_id, hall_id)      references public.halls (tenant_id, id)
);

-- ---------------------------------------------------------------------
-- Bookings, holds and the double-booking guard
-- ---------------------------------------------------------------------
create table public.bookings (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references public.tenants (id) on delete cascade,
  booking_number  text not null,
  customer_id     uuid not null,
  enquiry_id      uuid,
  quotation_id    uuid,
  branch_id       uuid not null,
  event_date      date not null,
  slot            public.event_slot not null,
  event_type      text,
  guest_count     int,
  status          public.booking_status not null default 'confirmed',
  total_amount    numeric(12,2) not null default 0,
  currency        text not null,
  notes           text,
  created_by      uuid references public.users (id),
  cancelled_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, booking_number),
  foreign key (tenant_id, customer_id)  references public.customers (tenant_id, id),
  foreign key (tenant_id, enquiry_id)   references public.enquiries (tenant_id, id) on delete set null (enquiry_id),
  foreign key (tenant_id, quotation_id) references public.quotations (tenant_id, id) on delete set null (quotation_id),
  foreign key (tenant_id, branch_id)    references public.branches (tenant_id, id)
);
create index on public.bookings (tenant_id, event_date);

create table public.booking_halls (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  booking_id  uuid not null,
  hall_id     uuid not null,
  event_date  date not null,
  slot        public.event_slot not null,
  is_active   boolean not null default true,
  slot_span   int4range generated always as (public.slot_range(slot)) stored,
  created_at  timestamptz not null default now(),
  foreign key (tenant_id, booking_id) references public.bookings (tenant_id, id) on delete cascade,
  foreign key (tenant_id, hall_id)    references public.halls (tenant_id, id),
  -- Database-level guarantee: one active booking per hall per overlapping slot.
  constraint booking_halls_no_overlap exclude using gist (
    hall_id with =, event_date with =, slot_span with &&
  ) where (is_active)
);
create index on public.booking_halls (tenant_id, event_date);

create table public.booking_holds (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  hall_id      uuid not null,
  event_date   date not null,
  slot         public.event_slot not null,
  customer_id  uuid,
  enquiry_id   uuid,
  status       public.hold_status not null default 'active',
  expires_at   timestamptz not null,
  created_by   uuid references public.users (id),
  created_at   timestamptz not null default now(),
  foreign key (tenant_id, hall_id)     references public.halls (tenant_id, id) on delete cascade,
  foreign key (tenant_id, customer_id) references public.customers (tenant_id, id) on delete cascade,
  foreign key (tenant_id, enquiry_id)  references public.enquiries (tenant_id, id) on delete cascade
);
create index on public.booking_holds (tenant_id, hall_id, event_date) where status = 'active';

-- ---------------------------------------------------------------------
-- Billing
-- ---------------------------------------------------------------------
create table public.invoices (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references public.tenants (id) on delete cascade,
  invoice_number  text not null,
  booking_id      uuid,
  customer_id     uuid not null,
  branch_id       uuid not null,
  issue_date      date not null default current_date,
  due_date        date,
  status          public.invoice_status not null default 'issued',
  subtotal        numeric(12,2) not null default 0,
  discount        numeric(12,2) not null default 0,
  tax_label       text not null,
  tax_breakdown   jsonb not null default '[]'::jsonb,
  tax_amount      numeric(12,2) not null default 0,
  total           numeric(12,2) not null default 0 check (total >= 0),
  amount_paid     numeric(12,2) not null default 0 check (amount_paid >= 0),
  currency        text not null,
  notes           text,
  created_by      uuid references public.users (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, invoice_number),
  constraint invoice_not_overpaid check (amount_paid <= total),
  foreign key (tenant_id, booking_id)  references public.bookings (tenant_id, id) on delete set null (booking_id),
  foreign key (tenant_id, customer_id) references public.customers (tenant_id, id),
  foreign key (tenant_id, branch_id)   references public.branches (tenant_id, id)
);
create index on public.invoices (tenant_id, status);

create table public.invoice_items (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  invoice_id  uuid not null,
  hall_id     uuid,
  description text not null,
  quantity    numeric(10,2) not null default 1 check (quantity > 0),
  unit_price  numeric(12,2) not null check (unit_price >= 0),
  amount      numeric(12,2) generated always as (round(quantity * unit_price, 2)) stored,
  sort_order  int not null default 0,
  foreign key (tenant_id, invoice_id) references public.invoices (tenant_id, id) on delete cascade,
  foreign key (tenant_id, hall_id)    references public.halls (tenant_id, id)
);

create table public.payments (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  invoice_id   uuid not null,
  customer_id  uuid not null,
  amount       numeric(12,2) not null check (amount > 0),
  method       public.payment_method not null,
  reference    text,
  paid_at      timestamptz not null default now(),
  notes        text,
  recorded_by  uuid references public.users (id),
  created_at   timestamptz not null default now(),
  foreign key (tenant_id, invoice_id)  references public.invoices (tenant_id, id),
  foreign key (tenant_id, customer_id) references public.customers (tenant_id, id)
);
create index on public.payments (tenant_id, paid_at);

-- ---------------------------------------------------------------------
-- AI and audit
-- ---------------------------------------------------------------------
create table public.ai_conversations (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  user_id     uuid not null references public.users (id) on delete cascade,
  title       text not null default 'New conversation',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (tenant_id, id)
);

create table public.ai_messages (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants (id) on delete cascade,
  conversation_id  uuid not null,
  role             text not null check (role in ('user','assistant')),
  content          text not null,
  -- pending actions proposed by the AI (e.g. a draft quotation awaiting approval)
  proposal         jsonb,
  proposal_status  text check (proposal_status in ('pending','approved','rejected')),
  created_at       timestamptz not null default now(),
  foreign key (tenant_id, conversation_id) references public.ai_conversations (tenant_id, id) on delete cascade
);
create index on public.ai_messages (tenant_id, conversation_id, created_at);

create table public.audit_logs (
  id          bigint generated always as identity primary key,
  tenant_id   uuid references public.tenants (id) on delete cascade,
  actor_id    uuid references public.users (id) on delete set null,
  action      text not null,
  entity      text not null,
  entity_id   uuid,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index on public.audit_logs (tenant_id, created_at desc);

-- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['users','tenants','tenant_memberships','organizations','branches','venues','halls',
                           'customers','leads','enquiries','quotations','bookings','invoices','ai_conversations']
  loop
    execute format('create trigger %I_updated_at before update on public.%I
                    for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;
