-- "Book a demo" requests from the public website. Visitors (signed out) can only submit one through
-- submit_demo_request(), which validates and rate-limits. Only the platform super admin can read or
-- update them. They belong to no tenant.
create table if not exists public.demo_requests (
  id            uuid primary key default gen_random_uuid(),
  full_name     text not null check (length(full_name) between 2 and 100),
  business_name text not null check (length(business_name) between 2 and 120),
  phone         text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email         text check (email is null or (length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  city          text check (city is null or length(city) <= 80),
  venues        text check (venues is null or venues in ('1', '2-3', '4-10', '10+')),
  message       text check (message is null or length(message) <= 2000),
  source        text check (source is null or length(source) <= 100),
  status        text not null default 'new' check (status in ('new', 'contacted', 'closed')),
  notes         text check (notes is null or length(notes) <= 2000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists demo_requests_created_idx on public.demo_requests (created_at desc);
create index if not exists demo_requests_phone_idx on public.demo_requests (phone, created_at desc);

alter table public.demo_requests enable row level security;
alter table public.demo_requests force row level security;

drop policy if exists demo_requests_admin_read on public.demo_requests;
create policy demo_requests_admin_read on public.demo_requests for select to authenticated
  using (public.is_super_admin());
drop policy if exists demo_requests_admin_update on public.demo_requests;
create policy demo_requests_admin_update on public.demo_requests for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
-- No insert or delete policy: inserts go through submit_demo_request() only.
revoke all on public.demo_requests from anon;
revoke insert, delete on public.demo_requests from authenticated;

create or replace function public.submit_demo_request(p jsonb)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_phone text := public.normalize_phone(p ->> 'phone');
  v_email text := nullif(lower(trim(coalesce(p ->> 'email', ''))), '');
  rid uuid;
begin
  if v_phone is null then raise exception 'Enter a valid mobile number'; end if;
  -- Light abuse limits: a number can ask 3 times a day; the whole site takes at most 60 an hour.
  if (select count(*) from public.demo_requests where phone = v_phone and created_at > now() - interval '1 day') >= 3 then
    raise exception 'We already have your request and will call you soon.';
  end if;
  if (select count(*) from public.demo_requests where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Too many requests right now. Please try again in a while.';
  end if;
  insert into public.demo_requests (full_name, business_name, phone, email, city, venues, message, source)
  values (trim(p ->> 'full_name'), trim(p ->> 'business_name'), v_phone, v_email,
          nullif(trim(coalesce(p ->> 'city', '')), ''), nullif(p ->> 'venues', ''),
          nullif(trim(coalesce(p ->> 'message', '')), ''), nullif(left(p ->> 'source', 100), ''))
  returning id into rid;
  return rid;
end $$;
revoke execute on function public.submit_demo_request(jsonb) from public;
grant execute on function public.submit_demo_request(jsonb) to anon, authenticated;

create or replace function public.demo_requests_touch()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists demo_requests_touch on public.demo_requests;
create trigger demo_requests_touch before update on public.demo_requests
  for each row execute function public.demo_requests_touch();
