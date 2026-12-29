-- =====================================================================
-- Configurable time slots, bookings for any hours, hour-band pricing and
-- a buffer between bookings.
--
-- Time model: every booking, hall reservation and hold carries a time
-- range on its event date, in minutes from midnight ([start_min, end_min),
-- 0..1440). The legacy slots (morning / evening / full_day) become named
-- time slots per business with editable times; rows that only give a slot
-- get that slot's times filled in by a trigger.
--
-- No double booking: booking_halls.span = [start, end + buffer) and the
-- exclusion constraint now works on those ranges, so a buffer set by the
-- business keeps a gap after every booking for cleaning and setup.
--
-- Pricing for a hall:
--   named slot priced as half day / full day -> that price
--   any other duration -> the cheapest of: hour bands that cover it,
--     the half-day price (if within the business's half-day hours),
--     the full-day price.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Business settings
-- ---------------------------------------------------------------------
alter table public.tenants
  add column booking_buffer_minutes int not null default 0 check (booking_buffer_minutes between 0 and 720),
  add column half_day_hours numeric(4,1) not null default 6 check (half_day_hours > 0 and half_day_hours <= 24);

-- ---------------------------------------------------------------------
-- Named time slots
-- ---------------------------------------------------------------------
create table public.time_slots (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  name         text not null check (length(trim(name)) between 1 and 40),
  start_min    int  not null,
  end_min      int  not null,
  price_basis  text not null default 'hours' check (price_basis in ('half_day', 'full_day', 'hours')),
  -- The three built-in slots used by enquiries and quotations; they can be renamed and re-timed, not deleted.
  legacy_key   public.event_slot,
  sort_order   int  not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (start_min >= 0 and end_min <= 1440 and start_min < end_min),
  unique (tenant_id, id),
  unique (tenant_id, legacy_key)
);
create trigger time_slots_updated before update on public.time_slots for each row execute function public.set_updated_at();

alter table public.time_slots enable row level security;
alter table public.time_slots force row level security;
create policy time_slots_read on public.time_slots for select to authenticated using (public.is_member(tenant_id));
grant select, insert, update, delete on public.time_slots to authenticated, service_role;
revoke all on public.time_slots from anon;

create or replace function public.seed_time_slots(p_tenant uuid)
returns void language sql security definer set search_path = public as $$
  insert into public.time_slots (tenant_id, name, start_min, end_min, price_basis, legacy_key, sort_order) values
    (p_tenant, 'Morning',  6 * 60, 15 * 60, 'half_day', 'morning',  1),
    (p_tenant, 'Evening', 16 * 60, 24 * 60, 'half_day', 'evening',  2),
    (p_tenant, 'Full day', 6 * 60, 24 * 60, 'full_day', 'full_day', 3)
  on conflict (tenant_id, legacy_key) do nothing;
$$;
revoke execute on function public.seed_time_slots(uuid) from public, anon, authenticated;
select public.seed_time_slots(id) from public.tenants;

create or replace function public.tenants_seed_time_slots()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_time_slots(new.id);
  return new;
end $$;
create trigger tenants_seed_time_slots after insert on public.tenants
  for each row execute function public.tenants_seed_time_slots();

-- Times and price basis of a legacy slot for a business.
create or replace function public.slot_times(p_tenant uuid, p_slot public.event_slot)
returns table (start_min int, end_min int, basis text, label text)
language sql stable security definer set search_path = public as $$
  select s.start_min, s.end_min, s.price_basis, s.name
  from public.time_slots s where s.tenant_id = p_tenant and s.legacy_key = p_slot
$$;

create or replace function public.fmt_minutes(m int)
returns text language sql immutable as $$
  select lpad((m / 60)::text, 2, '0') || ':' || lpad((m % 60)::text, 2, '0')
$$;
create or replace function public.fmt_range(s int, e int)
returns text language sql immutable as $$ select public.fmt_minutes(s) || '–' || public.fmt_minutes(e) $$;

-- ---------------------------------------------------------------------
-- Hour bands: [{"hours": 4, "price": 25000}, {"hours": 8, "price": 45000}]
-- ---------------------------------------------------------------------
alter table public.halls add column price_bands jsonb not null default '[]'::jsonb
  check (jsonb_typeof(price_bands) = 'array' and jsonb_array_length(price_bands) <= 12);

create or replace function public.hall_price(p_hall uuid, p_minutes int, p_basis text)
returns numeric language sql stable set search_path = public as $$
  select case p_basis
    when 'full_day' then h.price_full_day
    when 'half_day' then h.price_half_day
    else coalesce((
      select min(o.price) from (
        select (b ->> 'price')::numeric as price, (b ->> 'hours')::numeric as hours from jsonb_array_elements(h.price_bands) b
        union all select h.price_half_day, t.half_day_hours
        union all select h.price_full_day, 24
      ) o where o.price > 0 and o.hours * 60 >= p_minutes), h.price_full_day)
  end
  from public.halls h join public.tenants t on t.id = h.tenant_id where h.id = p_hall
$$;

-- ---------------------------------------------------------------------
-- Time ranges on bookings, hall reservations and holds
-- ---------------------------------------------------------------------
alter table public.bookings      add column start_min int, add column end_min int, add column slot_label text;
alter table public.booking_halls add column start_min int, add column end_min int, add column buffer_min int not null default 0 check (buffer_min between 0 and 720);
alter table public.booking_holds add column start_min int, add column end_min int;

update public.bookings b set start_min = s.start_min, end_min = s.end_min, slot_label = s.name
  from public.time_slots s where s.tenant_id = b.tenant_id and s.legacy_key = b.slot;
update public.booking_halls b set start_min = s.start_min, end_min = s.end_min
  from public.time_slots s where s.tenant_id = b.tenant_id and s.legacy_key = b.slot;
update public.booking_holds b set start_min = s.start_min, end_min = s.end_min
  from public.time_slots s where s.tenant_id = b.tenant_id and s.legacy_key = b.slot;

-- Rows written with only a legacy slot get that slot's current times.
create or replace function public.fill_slot_times()
returns trigger language plpgsql security definer set search_path = public as $$
declare s record;
begin
  if new.start_min is null or new.end_min is null then
    select * into s from public.slot_times(new.tenant_id, new.slot);
    if not found then raise exception 'Give a start and end time for this booking'; end if;
    new.start_min := s.start_min; new.end_min := s.end_min;
  end if;
  return new;
end $$;
create trigger bookings_fill_times      before insert on public.bookings      for each row execute function public.fill_slot_times();
create trigger booking_halls_fill_times before insert on public.booking_halls for each row execute function public.fill_slot_times();
create trigger booking_holds_fill_times before insert on public.booking_holds for each row execute function public.fill_slot_times();

do $$
declare t text;
begin
  foreach t in array array['bookings', 'booking_halls', 'booking_holds'] loop
    execute format('alter table public.%I alter column start_min set not null, alter column end_min set not null', t);
    execute format('alter table public.%I add constraint %I check (start_min >= 0 and end_min <= 1440 and start_min < end_min)', t, t || '_time_range');
  end loop;
end $$;

alter table public.booking_halls drop constraint booking_halls_no_overlap;
alter table public.booking_halls drop column slot_span;
alter table public.booking_halls add column span int4range generated always as (int4range(start_min, end_min + buffer_min)) stored;
-- Database-level guarantee: one active booking per hall per overlapping time (including the buffer).
alter table public.booking_halls add constraint booking_halls_no_overlap exclude using gist (
  hall_id with =, event_date with =, span with &&
) where (is_active);

-- ---------------------------------------------------------------------
-- Availability for any time range
-- ---------------------------------------------------------------------
create or replace function public.check_hall_availability_at(
  p_tenant uuid, p_date date, p_start int, p_end int, p_basis text default 'hours',
  p_branch uuid default null, p_ignore_enquiry uuid default null)
returns table (
  hall_id uuid, hall_name text, venue_name text, branch_id uuid, branch_name text,
  capacity_seated int, capacity_floating int, price numeric, available boolean, conflict text,
  is_combined boolean, includes text)
language plpgsql stable security definer set search_path = public as $$
declare buf int;
begin
  if not public.is_member(p_tenant) then raise exception 'Not a member of this business' using errcode = '42501'; end if;
  if p_start is null or p_end is null or p_start < 0 or p_end > 1440 or p_start >= p_end then
    raise exception 'Pick a start time before the end time';
  end if;
  select booking_buffer_minutes into buf from public.tenants where id = p_tenant;
  return query
  select h.id, h.name, v.name, b.id, b.name, h.capacity_seated, h.capacity_floating,
         public.hall_price(h.id, p_end - p_start, p_basis),
         (bk.booking_number is null and hd.id is null and coalesce(array_length(un.u, 1), 0) > 0 and pi.name is null),
         case
           when coalesce(array_length(un.u, 1), 0) = 0 then 'Combined hall has no halls set up'
           when pi.name is not null then pi.name || ' is inactive'
           when bk.booking_number is not null then
             case when bk.part_id <> h.id then bk.part_name || ' booked'
                  when bk.sold_as_name is not null then 'Booked as ' || bk.sold_as_name
                  else 'Booked' end
             || ' (' || bk.booking_number || ', ' || public.fmt_range(bk.start_min, bk.end_min)
             || case when bk.buffer_min > 0 or buf > 0 then ' + ' || greatest(bk.buffer_min, buf) || ' min buffer' else '' end || ')'
           when hd.id is not null then
             case when hd.hall_id <> h.id then hd.name || ' on hold' else 'On hold' end
             || ' ' || public.fmt_range(hd.start_min, hd.end_min)
             || ' until ' || to_char(hd.expires_at at time zone t.timezone, 'DD Mon HH24:MI')
         end,
         h.is_combined,
         case when h.is_combined then
           (select string_agg(x.name, ' + ' order by x.name) from public.halls x where x.id = any (un.u)) end
  from public.halls h
  join public.venues v on v.id = h.venue_id
  join public.branches b on b.id = h.branch_id
  join public.tenants t on t.id = h.tenant_id
  cross join lateral (select public.hall_units(h.id) u) un
  left join lateral (
    select x.name from public.halls x where x.id = any (un.u) and not x.is_active limit 1) pi on true
  left join lateral (
    select bo.booking_number, bh.start_min, bh.end_min, bh.buffer_min, bh.hall_id part_id, ph.name part_name, sa.name sold_as_name
    from public.booking_halls bh
    join public.bookings bo on bo.id = bh.booking_id
    join public.halls ph on ph.id = bh.hall_id
    left join public.halls sa on sa.id = bh.sold_as_hall_id
    where bh.hall_id = any (un.u) and bh.event_date = p_date and bh.is_active
      -- The current buffer applies to existing bookings too, even if they were made before it was raised.
      and int4range(bh.start_min, bh.end_min + greatest(bh.buffer_min, buf)) && int4range(p_start, p_end + buf)
    order by bh.start_min
    limit 1) bk on true
  left join lateral (
    select ho.id, ho.expires_at, ho.hall_id, ho.start_min, ho.end_min, hh.name from public.booking_holds ho
    join public.halls hh on hh.id = ho.hall_id
    where ho.tenant_id = p_tenant and ho.event_date = p_date and ho.status = 'active' and ho.expires_at > now()
      and public.hall_units(ho.hall_id) && un.u
      and int4range(ho.start_min, ho.end_min + buf) && int4range(p_start, p_end + buf)
      and (p_ignore_enquiry is null or ho.enquiry_id is distinct from p_ignore_enquiry)
    limit 1) hd on true
  where h.tenant_id = p_tenant and h.is_active and v.is_active and b.is_active
    and (p_branch is null or h.branch_id = p_branch)
  order by b.name, v.name, h.is_combined, h.name;
end $$;

-- The named-slot form used by enquiries, the availability page and the assistant.
create or replace function public.check_hall_availability(
  p_tenant uuid, p_date date, p_slot public.event_slot,
  p_branch uuid default null, p_ignore_enquiry uuid default null)
returns table (
  hall_id uuid, hall_name text, venue_name text, branch_id uuid, branch_name text,
  capacity_seated int, capacity_floating int, price numeric, available boolean, conflict text,
  is_combined boolean, includes text)
language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  if not public.is_member(p_tenant) then raise exception 'Not a member of this business' using errcode = '42501'; end if;
  select * into s from public.slot_times(p_tenant, p_slot);
  if not found then raise exception 'Unknown slot %', p_slot; end if;
  return query select * from public.check_hall_availability_at(p_tenant, p_date, s.start_min, s.end_min, s.basis, p_branch, p_ignore_enquiry);
end $$;

create or replace function public.place_hold(
  p_tenant uuid, p_hall uuid, p_date date, p_slot public.event_slot,
  p_customer uuid default null, p_enquiry uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid; ok boolean; why text; mins int; s record;
begin
  perform public.assert_role(p_tenant, public.roles_sales());
  select * into s from public.slot_times(p_tenant, p_slot);
  if not found then raise exception 'Unknown slot %', p_slot; end if;
  perform public.lock_hall_units(array[p_hall], p_date);
  select a.available, a.conflict into ok, why
    from public.check_hall_availability_at(p_tenant, p_date, s.start_min, s.end_min, s.basis, null, p_enquiry) a where a.hall_id = p_hall;
  if ok is null then raise exception 'Hall not found'; end if;
  if not ok then raise exception 'Hall is not available for that date and slot: %', why; end if;
  select hold_minutes into mins from public.tenants where id = p_tenant;
  insert into public.booking_holds (tenant_id, hall_id, event_date, slot, start_min, end_min, customer_id, enquiry_id, expires_at, created_by)
  values (p_tenant, p_hall, p_date, p_slot, s.start_min, s.end_min, p_customer, p_enquiry, now() + make_interval(mins => mins), auth.uid())
  returning id into hid;
  return hid;
end $$;

-- ---------------------------------------------------------------------
-- Time slots: replace the business's list in one go.
-- payload: [{id?, name, start_min, end_min, price_basis, is_active}] (order = display order)
-- ---------------------------------------------------------------------
create or replace function public.save_time_slots(p_tenant uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare item jsonb; n int := 0; keep uuid[] := '{}'; v_id uuid;
begin
  perform public.assert_role(p_tenant, public.roles_admin());
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) = 0 then raise exception 'Add at least one time slot'; end if;
  if jsonb_array_length(p) > 20 then raise exception 'Up to 20 time slots'; end if;
  for item in select * from jsonb_array_elements(p) loop
    n := n + 1;
    v_id := nullif(item ->> 'id', '')::uuid;
    if v_id is not null and not exists (select 1 from public.time_slots where id = v_id and tenant_id = p_tenant) then
      raise exception 'Time slot not found';
    end if;
    if v_id is null then
      insert into public.time_slots (tenant_id, name, start_min, end_min, price_basis, is_active, sort_order)
      values (p_tenant, trim(item ->> 'name'), (item ->> 'start_min')::int, (item ->> 'end_min')::int,
              coalesce(item ->> 'price_basis', 'hours'), coalesce((item ->> 'is_active')::boolean, true), n)
      returning id into v_id;
    else
      update public.time_slots set name = trim(item ->> 'name'), start_min = (item ->> 'start_min')::int, end_min = (item ->> 'end_min')::int,
             price_basis = coalesce(item ->> 'price_basis', 'hours'), is_active = coalesce((item ->> 'is_active')::boolean, true), sort_order = n
       where id = v_id;
    end if;
    keep := keep || v_id;
  end loop;
  if exists (select 1 from public.time_slots where tenant_id = p_tenant and legacy_key is not null and id <> all (keep)) then
    raise exception 'Morning, Evening and Full day are used by enquiries and quotations; rename, re-time or switch them off instead of deleting';
  end if;
  delete from public.time_slots where tenant_id = p_tenant and id <> all (keep);
end $$;
revoke execute on function public.save_time_slots(uuid, jsonb) from public, anon;
grant execute on function public.save_time_slots(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- confirm_booking: the time comes from (first match)
--   slot_id                -> a named time slot of the business
--   start_min + end_min    -> any hours ("custom")
--   slot                   -> a legacy slot (enquiries, quotations)
-- ---------------------------------------------------------------------
create or replace function public.confirm_booking(p_tenant uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  t public.tenants;
  v_date date := (p ->> 'event_date')::date;
  v_slot public.event_slot;
  v_slot_id uuid := nullif(p ->> 'slot_id', '')::uuid;
  v_start int; v_end int; v_basis text; v_label text; v_when text;
  v_customer uuid := (p ->> 'customer_id')::uuid;
  v_enquiry uuid := nullif(p ->> 'enquiry_id', '')::uuid;
  v_quote uuid := nullif(p ->> 'quotation_id', '')::uuid;
  v_branch uuid;
  hall uuid; halls uuid[]; unit uuid;
  dup text;
  bad record;
  bid uuid; iid uuid;
  items jsonb; item jsonb; i int := 0;
  sub numeric := 0; disc numeric := coalesce((p ->> 'discount')::numeric, 0); tax jsonb;
  q public.quotations;
  now_local timestamp;
begin
  perform public.assert_role(p_tenant, public.roles_sales());
  select * into t from public.tenants where id = p_tenant;
  now_local := now() at time zone t.timezone;
  if v_date is null or v_customer is null then raise exception 'Customer and date are required'; end if;

  -- Resolve the time range and how it is priced.
  if v_slot_id is not null then
    select s.start_min, s.end_min, s.price_basis, s.name, coalesce(s.legacy_key, 'custom')
      into v_start, v_end, v_basis, v_label, v_slot
      from public.time_slots s where s.id = v_slot_id and s.tenant_id = p_tenant and s.is_active;
    if not found then raise exception 'Time slot not found'; end if;
  elsif nullif(p ->> 'start_min', '') is not null then
    v_start := (p ->> 'start_min')::int; v_end := (p ->> 'end_min')::int;
    v_slot := 'custom'; v_basis := 'hours'; v_label := null;
    if v_end is null or v_start < 0 or v_end > 1440 or v_start >= v_end then raise exception 'Pick a start time before the end time'; end if;
    if v_end - v_start < 30 then raise exception 'A booking must be at least 30 minutes'; end if;
    if v_start % 15 <> 0 or v_end % 15 <> 0 then raise exception 'Times must be on the quarter hour'; end if;
  elsif nullif(p ->> 'slot', '') is not null then
    v_slot := (p ->> 'slot')::public.event_slot;
    select s.start_min, s.end_min, s.basis, s.label into v_start, v_end, v_basis, v_label from public.slot_times(p_tenant, v_slot) s;
    if not found then raise exception 'Unknown slot %', v_slot; end if;
  else
    raise exception 'Pick a time slot or a start and end time';
  end if;
  v_when := coalesce(v_label || ', ', trim_scale(round((v_end - v_start) / 60.0, 2))::text || ' hrs, ') || public.fmt_range(v_start, v_end);

  if v_date < now_local::date then raise exception 'Cannot book a date in the past'; end if;
  if v_date = now_local::date and v_end <= extract(hour from now_local) * 60 + extract(minute from now_local) then
    raise exception 'That time has already passed today';
  end if;

  select array_agg(distinct x::uuid order by x::uuid) into halls from jsonb_array_elements_text(coalesce(p -> 'hall_ids', '[]'::jsonb)) x;
  if halls is null or array_length(halls, 1) = 0 then raise exception 'Select at least one hall'; end if;

  select min(h.branch_id::text)::uuid into v_branch from public.halls h where h.id = any (halls) and h.tenant_id = p_tenant;
  if (select count(*) from public.halls h where h.id = any (halls) and h.tenant_id = p_tenant) <> array_length(halls, 1) then
    raise exception 'One or more halls were not found';
  end if;
  if (select count(distinct h.branch_id) from public.halls h where h.id = any (halls)) > 1 then
    raise exception 'All halls in a booking must be in the same branch';
  end if;
  if not exists (select 1 from public.customers c where c.id = v_customer and c.tenant_id = p_tenant) then
    raise exception 'Customer not found';
  end if;
  select ph.name into dup
  from unnest(halls) as r(id)
  cross join lateral unnest(public.hall_units(r.id)) as u(id)
  join public.halls ph on ph.id = u.id
  group by ph.id, ph.name having count(*) > 1 limit 1;
  if dup is not null then raise exception '% is already included in a combined hall you selected', dup; end if;

  perform public.lock_hall_units(halls, v_date);

  select a.hall_name, a.conflict into bad
  from public.check_hall_availability_at(p_tenant, v_date, v_start, v_end, v_basis, null, v_enquiry) a
  where a.hall_id = any (halls) and not a.available limit 1;
  if found then
    raise exception '% is not available: %', bad.hall_name, bad.conflict using errcode = '23P01';
  end if;
  if (select count(*) from public.check_hall_availability_at(p_tenant, v_date, v_start, v_end, v_basis, null, v_enquiry) a where a.hall_id = any (halls)) <> array_length(halls, 1) then
    raise exception 'One or more halls are inactive';
  end if;

  -- Line items: from quotation > explicit > from hall pricing for this time
  if v_quote is not null then
    select * into q from public.quotations where id = v_quote and tenant_id = p_tenant;
    if not found then raise exception 'Quotation not found'; end if;
    if q.status in ('rejected','expired') then raise exception 'Quotation is %', q.status; end if;
    select coalesce(jsonb_agg(jsonb_build_object('hall_id', qi.hall_id, 'description', qi.description,
             'quantity', qi.quantity, 'unit_price', qi.unit_price) order by qi.sort_order), '[]'::jsonb)
      into items from public.quotation_items qi where qi.quotation_id = v_quote;
    disc := q.discount;
  elsif jsonb_typeof(p -> 'items') = 'array' and jsonb_array_length(p -> 'items') > 0 then
    items := p -> 'items';
  else
    select jsonb_agg(jsonb_build_object('hall_id', h.id,
             'description', h.name
               || coalesce(' (' || (select string_agg(x.name, ' + ' order by x.name) from public.halls x where h.is_combined and x.id = any (public.hall_units(h.id))) || ')', '')
               || ' hire – ' || v_when || ' (' || to_char(v_date, 'DD Mon YYYY') || ')',
             'quantity', 1,
             'unit_price', public.hall_price(h.id, v_end - v_start, v_basis)))
      into items from public.halls h where h.id = any (halls);
  end if;

  for item in select * from jsonb_array_elements(items) loop
    sub := sub + round(coalesce((item ->> 'quantity')::numeric, 1) * (item ->> 'unit_price')::numeric, 2);
  end loop;
  if disc < 0 or disc > sub then raise exception 'Discount must be between 0 and the subtotal'; end if;
  tax := public.compute_tax(p_tenant, sub - disc);

  insert into public.bookings (tenant_id, booking_number, customer_id, enquiry_id, quotation_id, branch_id, event_date, slot,
       start_min, end_min, slot_label, event_type, guest_count, status, total_amount, currency, notes, created_by)
  values (p_tenant, public.next_doc_number(p_tenant, 'booking', t.booking_prefix), v_customer, v_enquiry, v_quote, v_branch,
       v_date, v_slot, v_start, v_end, v_label, p ->> 'event_type', nullif(p ->> 'guest_count', '')::int, 'confirmed',
       (tax ->> 'total')::numeric, t.currency, p ->> 'notes', auth.uid())
  returning id into bid;

  begin
    foreach hall in array halls loop
      foreach unit in array public.hall_units(hall) loop
        insert into public.booking_halls (tenant_id, booking_id, hall_id, event_date, slot, start_min, end_min, buffer_min, sold_as_hall_id)
        values (p_tenant, bid, unit, v_date, v_slot, v_start, v_end, t.booking_buffer_minutes, case when unit <> hall then hall end);
      end loop;
    end loop;
  exception when exclusion_violation then
    raise exception 'That hall was just booked by someone else for this time' using errcode = '23P01';
  end;

  insert into public.invoices (tenant_id, invoice_number, booking_id, customer_id, branch_id, issue_date, due_date, status,
       subtotal, discount, tax_label, tax_breakdown, tax_amount, total, currency, created_by)
  values (p_tenant, public.next_doc_number(p_tenant, 'invoice', t.invoice_prefix), bid, v_customer, v_branch,
       now_local::date,
       least(v_date, now_local::date + coalesce(nullif(p ->> 'due_days', '')::int, 7)),
       'issued', sub, disc, t.tax_label, tax -> 'breakdown', (tax ->> 'tax_amount')::numeric, (tax ->> 'total')::numeric,
       t.currency, auth.uid())
  returning id into iid;

  for item in select * from jsonb_array_elements(items) loop
    insert into public.invoice_items (tenant_id, invoice_id, hall_id, description, quantity, unit_price, sort_order)
    values (p_tenant, iid, nullif(item ->> 'hall_id', '')::uuid, item ->> 'description',
            coalesce((item ->> 'quantity')::numeric, 1), (item ->> 'unit_price')::numeric, i);
    i := i + 1;
  end loop;

  if v_enquiry is not null then
    update public.enquiries set status = 'converted' where id = v_enquiry and tenant_id = p_tenant;
    update public.booking_holds set status = 'converted' where enquiry_id = v_enquiry and tenant_id = p_tenant and status = 'active';
    update public.leads l set status = 'won' from public.enquiries e
     where e.id = v_enquiry and l.id = e.lead_id and l.tenant_id = p_tenant;
  end if;
  if v_quote is not null then
    update public.quotations set status = 'accepted' where id = v_quote and tenant_id = p_tenant;
    update public.leads set status = 'won' where id = q.lead_id and tenant_id = p_tenant;
  end if;

  return jsonb_build_object('booking_id', bid, 'invoice_id', iid);
end $$;
