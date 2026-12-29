-- =====================================================================
-- Combined halls: two or more physical halls (e.g. Hall A + Hall B with a
-- removable partition) sold together as one hall with its own name,
-- capacity and pricing.
--
-- Rule: bookings are only ever written against PHYSICAL halls. Booking a
-- combined hall writes one booking_halls row per component, tagged with
-- sold_as_hall_id. The existing booking_halls_no_overlap exclusion
-- constraint therefore keeps guaranteeing "no double booking" across
-- combined and individual sales. Holds stay a single row on the hall that
-- was held; availability expands both sides to physical halls.
-- =====================================================================

alter table public.halls add column is_combined boolean not null default false;

create table public.hall_components (
  tenant_id          uuid not null references public.tenants (id) on delete cascade,
  combined_hall_id   uuid not null,
  component_hall_id  uuid not null,
  created_at         timestamptz not null default now(),
  primary key (combined_hall_id, component_hall_id),
  check (combined_hall_id <> component_hall_id),
  constraint hall_components_combined_fkey  foreign key (tenant_id, combined_hall_id)  references public.halls (tenant_id, id) on delete cascade,
  constraint hall_components_component_fkey foreign key (tenant_id, component_hall_id) references public.halls (tenant_id, id) on delete cascade
);
create index on public.hall_components (tenant_id, component_hall_id);

alter table public.booking_halls add column sold_as_hall_id uuid;
alter table public.booking_halls add constraint booking_halls_sold_as_fkey
  foreign key (tenant_id, sold_as_hall_id) references public.halls (tenant_id, id);
-- Name the original hall FK so API embeds can disambiguate (halls!booking_halls_hall_fkey).
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.booking_halls'::regclass and contype = 'f'
     and conkey = array[(select attnum from pg_attribute where attrelid = 'public.booking_halls'::regclass and attname = 'tenant_id'),
                        (select attnum from pg_attribute where attrelid = 'public.booking_halls'::regclass and attname = 'hall_id')]::int2[];
  if c is not null and c <> 'booking_halls_hall_fkey' then
    execute format('alter table public.booking_halls rename constraint %I to booking_halls_hall_fkey', c);
  end if;
end $$;

-- Physical halls behind a hall: its components if combined, otherwise itself.
create or replace function public.hall_units(p_hall uuid)
returns uuid[] language sql stable set search_path = public as $$
  select case when h.is_combined
    then coalesce((select array_agg(c.component_hall_id order by c.component_hall_id)
                   from public.hall_components c where c.combined_hall_id = h.id), '{}'::uuid[])
    else array[h.id] end
  from public.halls h where h.id = p_hall
$$;

-- ---------------------------------------------------------------------
-- Integrity guards
-- ---------------------------------------------------------------------
create or replace function public.hall_components_guard()
returns trigger language plpgsql set search_path = public as $$
declare combo public.halls; part public.halls;
begin
  select * into combo from public.halls where id = new.combined_hall_id;
  select * into part  from public.halls where id = new.component_hall_id;
  if not combo.is_combined then raise exception '% is not a combined hall', combo.name; end if;
  if part.is_combined then raise exception 'A combined hall cannot include another combined hall (%)', part.name; end if;
  if combo.venue_id <> part.venue_id then raise exception 'Combined halls must be made of halls in the same venue'; end if;
  return new;
end $$;
create trigger hall_components_guard before insert or update on public.hall_components
  for each row execute function public.hall_components_guard();

create or replace function public.halls_combine_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.is_combined is distinct from old.is_combined and exists (
       select 1 from public.hall_components c where c.combined_hall_id = new.id or c.component_hall_id = new.id) then
    raise exception 'Cannot change whether % is a combined hall while it is part of a combination', new.name;
  end if;
  if new.venue_id is distinct from old.venue_id and exists (
       select 1 from public.hall_components c where c.combined_hall_id = new.id or c.component_hall_id = new.id) then
    raise exception 'Cannot move % to another venue while it is part of a combined hall', new.name;
  end if;
  return new;
end $$;
create trigger halls_combine_guard before update on public.halls
  for each row execute function public.halls_combine_guard();

-- ---------------------------------------------------------------------
-- RLS, grants, audit
-- ---------------------------------------------------------------------
alter table public.hall_components enable row level security;
alter table public.hall_components force row level security;
create policy hall_components_read on public.hall_components for select to authenticated using (public.is_member(tenant_id));
-- Writes go through save_combined_hall().
grant select, insert, update, delete on public.hall_components to authenticated, service_role;
revoke all on public.hall_components from anon;

-- ---------------------------------------------------------------------
-- Create / update a combined hall.
-- payload: {id?, name, component_ids:[..], capacity_seated, capacity_floating,
--           price_full_day, price_half_day, amenities:[..], is_active}
-- ---------------------------------------------------------------------
create or replace function public.save_combined_hall(p_tenant uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  parts uuid[]; v_venue uuid; old_parts uuid[];
begin
  perform public.assert_role(p_tenant, public.roles_manage());
  select array_agg(distinct x::uuid order by x::uuid) into parts from jsonb_array_elements_text(coalesce(p -> 'component_ids', '[]'::jsonb)) x;
  if parts is null or array_length(parts, 1) < 2 then raise exception 'Pick at least two halls to combine'; end if;
  if (select count(*) from public.halls h where h.id = any (parts) and h.tenant_id = p_tenant and not h.is_combined) <> array_length(parts, 1) then
    raise exception 'Only individual halls of this business can be combined';
  end if;
  if (select count(distinct h.venue_id) from public.halls h where h.id = any (parts)) > 1 then
    raise exception 'All halls in a combination must be in the same venue';
  end if;
  select h.venue_id into v_venue from public.halls h where h.id = parts[1];
  if length(trim(coalesce(p ->> 'name', ''))) < 2 then raise exception 'Hall name is required'; end if;

  if v_id is null then
    insert into public.halls (tenant_id, venue_id, branch_id, name, hall_type, capacity_seated, capacity_floating,
                              price_full_day, price_half_day, amenities, is_active, is_combined)
    select p_tenant, v_venue, h.branch_id, trim(p ->> 'name'), h.hall_type,
           coalesce((p ->> 'capacity_seated')::int, 0), coalesce((p ->> 'capacity_floating')::int, 0),
           coalesce((p ->> 'price_full_day')::numeric, 0), coalesce((p ->> 'price_half_day')::numeric, 0),
           coalesce(array(select jsonb_array_elements_text(p -> 'amenities')), '{}'),
           coalesce((p ->> 'is_active')::boolean, true), true
    from public.halls h where h.id = parts[1]
    returning id into v_id;
  else
    if not exists (select 1 from public.halls where id = v_id and tenant_id = p_tenant and is_combined) then
      raise exception 'Combined hall not found';
    end if;
    select array_agg(component_hall_id order by component_hall_id) into old_parts from public.hall_components where combined_hall_id = v_id;
    if old_parts is distinct from parts and exists (
         select 1 from public.booking_halls bh join public.tenants t on t.id = bh.tenant_id
          where bh.sold_as_hall_id = v_id and bh.is_active and bh.event_date >= (now() at time zone t.timezone)::date) then
      raise exception 'This combined hall has upcoming bookings, so its halls cannot be changed. Create a new combination instead.';
    end if;
    delete from public.hall_components where combined_hall_id = v_id and component_hall_id <> all (parts);
    update public.halls set venue_id = v_venue, name = trim(p ->> 'name'),
           capacity_seated = coalesce((p ->> 'capacity_seated')::int, 0), capacity_floating = coalesce((p ->> 'capacity_floating')::int, 0),
           price_full_day = coalesce((p ->> 'price_full_day')::numeric, 0), price_half_day = coalesce((p ->> 'price_half_day')::numeric, 0),
           amenities = coalesce(array(select jsonb_array_elements_text(p -> 'amenities')), '{}'),
           is_active = coalesce((p ->> 'is_active')::boolean, true)
     where id = v_id;
  end if;

  insert into public.hall_components (tenant_id, combined_hall_id, component_hall_id)
  select p_tenant, v_id, x from unnest(parts) x
  on conflict do nothing;
  return v_id;
end $$;
revoke execute on function public.save_combined_hall(uuid, jsonb) from public, anon;
grant execute on function public.save_combined_hall(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- Availability: a hall is free only when every physical hall behind it is
-- free and no hold covers any of them.
-- ---------------------------------------------------------------------
drop function if exists public.check_hall_availability(uuid, date, public.event_slot, uuid, uuid);
create function public.check_hall_availability(
  p_tenant uuid, p_date date, p_slot public.event_slot,
  p_branch uuid default null, p_ignore_enquiry uuid default null)
returns table (
  hall_id uuid, hall_name text, venue_name text, branch_id uuid, branch_name text,
  capacity_seated int, capacity_floating int, price numeric, available boolean, conflict text,
  is_combined boolean, includes text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_member(p_tenant) then raise exception 'Not a member of this business' using errcode = '42501'; end if;
  return query
  select h.id, h.name, v.name, b.id, b.name, h.capacity_seated, h.capacity_floating,
         case when p_slot = 'full_day' then h.price_full_day else h.price_half_day end,
         (bk.booking_number is null and hd.id is null and coalesce(array_length(un.u, 1), 0) > 0 and pi.name is null),
         case
           when coalesce(array_length(un.u, 1), 0) = 0 then 'Combined hall has no halls set up'
           when pi.name is not null then pi.name || ' is inactive'
           when bk.booking_number is not null then
             case when bk.part_id <> h.id then bk.part_name || ' booked'
                  when bk.sold_as_name is not null then 'Booked as ' || bk.sold_as_name
                  else 'Booked' end
             || ' (' || bk.booking_number || ', ' || replace(bk.slot::text, '_', ' ') || ')'
           when hd.id is not null then
             case when hd.hall_id <> h.id then hd.name || ' on hold' else 'On hold' end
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
    select bo.booking_number, bh.slot, bh.hall_id part_id, ph.name part_name, sa.name sold_as_name
    from public.booking_halls bh
    join public.bookings bo on bo.id = bh.booking_id
    join public.halls ph on ph.id = bh.hall_id
    left join public.halls sa on sa.id = bh.sold_as_hall_id
    where bh.hall_id = any (un.u) and bh.event_date = p_date and bh.is_active
      and bh.slot_span && public.slot_range(p_slot)
    limit 1) bk on true
  left join lateral (
    select ho.id, ho.expires_at, ho.hall_id, hh.name from public.booking_holds ho
    join public.halls hh on hh.id = ho.hall_id
    where ho.tenant_id = p_tenant and ho.event_date = p_date and ho.status = 'active' and ho.expires_at > now()
      and public.hall_units(ho.hall_id) && un.u
      and public.slot_range(ho.slot) && public.slot_range(p_slot)
      and (p_ignore_enquiry is null or ho.enquiry_id is distinct from p_ignore_enquiry)
    limit 1) hd on true
  where h.tenant_id = p_tenant and h.is_active and v.is_active and b.is_active
    and (p_branch is null or h.branch_id = p_branch)
  order by b.name, v.name, h.is_combined, h.name;
end $$;

-- Locks every physical hall behind the given halls for one date, in sorted order (no deadlocks).
create or replace function public.lock_hall_units(p_halls uuid[], p_date date)
returns void language plpgsql set search_path = public as $$
declare u uuid;
begin
  for u in select distinct x.id from unnest(p_halls) as h(id)
           cross join lateral unnest(public.hall_units(h.id)) as x(id) order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended(u::text || p_date::text, 0));
  end loop;
end $$;
revoke execute on function public.lock_hall_units(uuid[], date) from public, anon, authenticated;

create or replace function public.place_hold(
  p_tenant uuid, p_hall uuid, p_date date, p_slot public.event_slot,
  p_customer uuid default null, p_enquiry uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid; ok boolean; why text; mins int;
begin
  perform public.assert_role(p_tenant, public.roles_sales());
  perform public.lock_hall_units(array[p_hall], p_date);
  select a.available, a.conflict into ok, why from public.check_hall_availability(p_tenant, p_date, p_slot, null, p_enquiry) a where a.hall_id = p_hall;
  if ok is null then raise exception 'Hall not found'; end if;
  if not ok then raise exception 'Hall is not available for that date and slot: %', why; end if;
  select hold_minutes into mins from public.tenants where id = p_tenant;
  insert into public.booking_holds (tenant_id, hall_id, event_date, slot, customer_id, enquiry_id, expires_at, created_by)
  values (p_tenant, p_hall, p_date, p_slot, p_customer, p_enquiry, now() + make_interval(mins => mins), auth.uid())
  returning id into hid;
  return hid;
end $$;

-- ---------------------------------------------------------------------
-- confirm_booking: same contract as before; combined halls expand to
-- physical booking_halls rows tagged with sold_as_hall_id.
-- ---------------------------------------------------------------------
create or replace function public.confirm_booking(p_tenant uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  t public.tenants;
  v_date date := (p ->> 'event_date')::date;
  v_slot public.event_slot := (p ->> 'slot')::public.event_slot;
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
begin
  perform public.assert_role(p_tenant, public.roles_sales());
  select * into t from public.tenants where id = p_tenant;
  if v_date is null or v_slot is null or v_customer is null then raise exception 'Customer, date and slot are required'; end if;
  if v_date < (now() at time zone t.timezone)::date then raise exception 'Cannot book a date in the past'; end if;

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
  -- A combined hall and one of its own parts in the same booking would reserve that part twice.
  select ph.name into dup
  from unnest(halls) as r(id)
  cross join lateral unnest(public.hall_units(r.id)) as u(id)
  join public.halls ph on ph.id = u.id
  group by ph.id, ph.name having count(*) > 1 limit 1;
  if dup is not null then raise exception '% is already included in a combined hall you selected', dup; end if;

  perform public.lock_hall_units(halls, v_date);

  select a.hall_name, a.conflict into bad
  from public.check_hall_availability(p_tenant, v_date, v_slot, null, v_enquiry) a
  where a.hall_id = any (halls) and not a.available limit 1;
  if found then
    raise exception '% is not available: %', bad.hall_name, bad.conflict using errcode = '23P01';
  end if;
  if (select count(*) from public.check_hall_availability(p_tenant, v_date, v_slot, null, v_enquiry) a where a.hall_id = any (halls)) <> array_length(halls, 1) then
    raise exception 'One or more halls are inactive';
  end if;

  -- Line items: explicit > from quotation > from hall pricing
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
               || ' hire – ' || replace(v_slot::text, '_', ' ') || ' (' || to_char(v_date, 'DD Mon YYYY') || ')',
             'quantity', 1,
             'unit_price', case when v_slot = 'full_day' then h.price_full_day else h.price_half_day end))
      into items from public.halls h where h.id = any (halls);
  end if;

  for item in select * from jsonb_array_elements(items) loop
    sub := sub + round(coalesce((item ->> 'quantity')::numeric, 1) * (item ->> 'unit_price')::numeric, 2);
  end loop;
  if disc < 0 or disc > sub then raise exception 'Discount must be between 0 and the subtotal'; end if;
  tax := public.compute_tax(p_tenant, sub - disc);

  insert into public.bookings (tenant_id, booking_number, customer_id, enquiry_id, quotation_id, branch_id, event_date, slot,
       event_type, guest_count, status, total_amount, currency, notes, created_by)
  values (p_tenant, public.next_doc_number(p_tenant, 'booking', t.booking_prefix), v_customer, v_enquiry, v_quote, v_branch,
       v_date, v_slot, p ->> 'event_type', nullif(p ->> 'guest_count', '')::int, 'confirmed',
       (tax ->> 'total')::numeric, t.currency, p ->> 'notes', auth.uid())
  returning id into bid;

  begin
    foreach hall in array halls loop
      foreach unit in array public.hall_units(hall) loop
        insert into public.booking_halls (tenant_id, booking_id, hall_id, event_date, slot, sold_as_hall_id)
        values (p_tenant, bid, unit, v_date, v_slot, case when unit <> hall then hall end);
      end loop;
    end loop;
  exception when exclusion_violation then
    raise exception 'That hall was just booked by someone else for this date and slot' using errcode = '23P01';
  end;

  insert into public.invoices (tenant_id, invoice_number, booking_id, customer_id, branch_id, issue_date, due_date, status,
       subtotal, discount, tax_label, tax_breakdown, tax_amount, total, currency, created_by)
  values (p_tenant, public.next_doc_number(p_tenant, 'invoice', t.invoice_prefix), bid, v_customer, v_branch,
       (now() at time zone t.timezone)::date,
       least(v_date, (now() at time zone t.timezone)::date + coalesce(nullif(p ->> 'due_days', '')::int, 7)),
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

-- ---------------------------------------------------------------------
-- Dashboard: utilisation counts physical halls only; per-hall stats count
-- a booking under the hall it was sold as.
-- ---------------------------------------------------------------------
create or replace function public.dashboard_metrics(p_tenant uuid, p_branch uuid default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  tz text; today date; month_start date; res jsonb; active_halls int;
begin
  if not public.is_member(p_tenant) then raise exception 'Not a member of this business' using errcode = '42501'; end if;
  select timezone into tz from public.tenants where id = p_tenant;
  today := (now() at time zone tz)::date;
  month_start := date_trunc('month', today)::date;
  select count(*) into active_halls from public.halls where tenant_id = p_tenant and is_active and not is_combined and (p_branch is null or branch_id = p_branch);

  select jsonb_build_object(
    'today', today,
    'revenue_month', (select coalesce(sum(p.amount), 0) from public.payments p join public.invoices i on i.id = p.invoice_id
                       where p.tenant_id = p_tenant and (p.paid_at at time zone tz)::date >= month_start
                         and (p_branch is null or i.branch_id = p_branch)),
    'revenue_prev_month', (select coalesce(sum(p.amount), 0) from public.payments p join public.invoices i on i.id = p.invoice_id
                       where p.tenant_id = p_tenant and (p.paid_at at time zone tz)::date >= (month_start - interval '1 month')::date
                         and (p.paid_at at time zone tz)::date < month_start and (p_branch is null or i.branch_id = p_branch)),
    'invoiced_month', (select coalesce(sum(total), 0) from public.invoices where tenant_id = p_tenant and status <> 'void'
                       and issue_date >= month_start and (p_branch is null or branch_id = p_branch)),
    'outstanding', (select coalesce(sum(total - amount_paid), 0) from public.invoices where tenant_id = p_tenant
                       and status in ('issued','partially_paid') and (p_branch is null or branch_id = p_branch)),
    'upcoming_bookings', (select count(*) from public.bookings where tenant_id = p_tenant and status = 'confirmed'
                       and event_date >= today and (p_branch is null or branch_id = p_branch)),
    'bookings_month', (select count(*) from public.bookings where tenant_id = p_tenant and status <> 'cancelled'
                       and created_at >= month_start and (p_branch is null or branch_id = p_branch)),
    'open_enquiries', (select count(*) from public.enquiries where tenant_id = p_tenant and status in ('open','quoted')
                       and (p_branch is null or branch_id = p_branch)),
    'new_enquiries_month', (select count(*) from public.enquiries where tenant_id = p_tenant and created_at >= month_start
                       and (p_branch is null or branch_id = p_branch)),
    'conversion_rate', (select case when count(*) = 0 then 0 else round(100.0 * count(*) filter (where status = 'converted') / count(*), 1) end
                       from public.enquiries where tenant_id = p_tenant and created_at >= today - 90
                       and (p_branch is null or branch_id = p_branch)),
    'utilization_30d', (select case when active_halls = 0 then 0 else round(100.0 * count(distinct (bh.hall_id, bh.event_date)) / (active_halls * 30), 1) end
                       from public.booking_halls bh join public.halls h on h.id = bh.hall_id
                       where bh.tenant_id = p_tenant and bh.is_active and bh.event_date between today and today + 29
                       and (p_branch is null or h.branch_id = p_branch)),
    'active_halls', active_halls,
    'revenue_by_month', (select coalesce(jsonb_agg(jsonb_build_object('month', to_char(m, 'Mon YY'), 'collected', coalesce(c.amt, 0), 'invoiced', coalesce(iv.amt, 0)) order by m), '[]'::jsonb)
                       from generate_series(month_start - interval '5 months', month_start, interval '1 month') m
                       left join lateral (select sum(p.amount) amt from public.payments p join public.invoices i on i.id = p.invoice_id
                                          where p.tenant_id = p_tenant and date_trunc('month', p.paid_at at time zone tz) = m
                                            and (p_branch is null or i.branch_id = p_branch)) c on true
                       left join lateral (select sum(total) amt from public.invoices
                                          where tenant_id = p_tenant and status <> 'void' and date_trunc('month', issue_date) = m
                                            and (p_branch is null or branch_id = p_branch)) iv on true),
    'leads_by_status', (select coalesce(jsonb_agg(jsonb_build_object('status', s, 'count', coalesce(n, 0)) order by ord), '[]'::jsonb)
                       from unnest(enum_range(null::public.lead_status)) with ordinality as e(s, ord)
                       left join lateral (select count(*) n from public.leads l where l.tenant_id = p_tenant and l.status = e.s
                                          and (p_branch is null or l.branch_id = p_branch)) c on true),
    'bookings_by_hall', (select coalesce(jsonb_agg(x order by (x ->> 'bookings')::int desc), '[]'::jsonb) from (
                        select jsonb_build_object('hall', h.name, 'bookings', count(distinct bh.booking_id)) x
                        from public.halls h left join public.booking_halls bh on coalesce(bh.sold_as_hall_id, bh.hall_id) = h.id and bh.is_active
                          and bh.event_date >= today - 180
                        where h.tenant_id = p_tenant and h.is_active and (p_branch is null or h.branch_id = p_branch)
                        group by h.id, h.name) s),
    'upcoming_events', (select coalesce(jsonb_agg(x order by x ->> 'event_date'), '[]'::jsonb) from (
                        select jsonb_build_object('id', b.id, 'booking_number', b.booking_number, 'event_date', b.event_date,
                          'slot', b.slot, 'event_type', b.event_type, 'customer', c.full_name,
                          'halls', (select string_agg(distinct h.name, ', ') from public.booking_halls bh join public.halls h on h.id = coalesce(bh.sold_as_hall_id, bh.hall_id) where bh.booking_id = b.id)) x
                        from public.bookings b join public.customers c on c.id = b.customer_id
                        where b.tenant_id = p_tenant and b.status = 'confirmed' and b.event_date >= today
                          and (p_branch is null or b.branch_id = p_branch)
                        order by b.event_date limit 6) s),
    'recent_payments', (select coalesce(jsonb_agg(x order by x ->> 'paid_at' desc), '[]'::jsonb) from (
                        select jsonb_build_object('id', p.id, 'amount', p.amount, 'method', p.method, 'paid_at', p.paid_at,
                          'customer', c.full_name, 'invoice_number', i.invoice_number, 'invoice_id', i.id) x
                        from public.payments p join public.customers c on c.id = p.customer_id join public.invoices i on i.id = p.invoice_id
                        where p.tenant_id = p_tenant and (p_branch is null or i.branch_id = p_branch)
                        order by p.paid_at desc limit 6) s)
  ) into res;
  return res;
end $$;
