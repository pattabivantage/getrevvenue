-- 1. Customers get an optional alternate mobile number.
-- 2. A booking can keep the photo of the paper order it was made from. The photo is stored in the private
--    Storage bucket "booking-photos" under "<tenant id>/...". The bucket has no policies: only the app
--    server (service role) reads and writes it, after checking the user's business and role, and the
--    browser only ever gets short-lived signed links.
alter table public.customers
  add column if not exists alt_mobile text check (alt_mobile is null or alt_mobile ~ '^\+?[0-9 ()-]{7,20}$');
alter table public.bookings
  add column if not exists order_photo_path text check (order_photo_path is null or length(order_photo_path) <= 300);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('booking-photos', 'booking-photos', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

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
  v_ac numeric := coalesce(nullif(p ->> 'ac_charge', '')::numeric, 0);
  v_eb numeric := coalesce(nullif(p ->> 'eb_charge', '')::numeric, 0);
  v_food text := nullif(p ->> 'food_service', '');
  v_ref text := nullif(trim(coalesce(p ->> 'referred_by', '')), '');
  v_pax int := nullif(p ->> 'guest_count', '')::int;
  v_photo text := nullif(p ->> 'order_photo_path', '');
begin
  perform public.assert_role(p_tenant, public.roles_sales());
  select * into t from public.tenants where id = p_tenant;
  now_local := now() at time zone t.timezone;
  if v_date is null or v_customer is null then raise exception 'Customer and date are required'; end if;
  if v_ac < 0 or v_eb < 0 then raise exception 'AC and EB charges cannot be negative'; end if;
  if v_food is not null and v_food not in ('buffet', 'dine') then raise exception 'Food service must be buffet or dine'; end if;
  if length(v_ref) > 200 then raise exception 'Referral is too long (200 characters at most)'; end if;
  if v_pax is not null and v_pax < 1 then raise exception 'Number of pax must be at least 1'; end if;
  -- Order photos are stored under the business's own folder: "<tenant id>/<file>".
  if v_photo is not null and (split_part(v_photo, '/', 1) <> p_tenant::text or v_photo !~ '^[0-9a-f-]{36}/[A-Za-z0-9/_.-]{1,200}$' or v_photo ~ '\.\.') then
    raise exception 'Invalid order photo';
  end if;

  -- Resolve the time range and how it is priced.
  if v_slot_id is not null then
    select s.start_min, s.end_min, s.price_basis, s.name, coalesce(s.legacy_key, 'custom')
      into v_start, v_end, v_basis, v_label, v_slot
      from public.time_slots s where s.id = v_slot_id and s.tenant_id = p_tenant and s.is_active;
    if not found then raise exception 'Time slot not found'; end if;
  elsif nullif(p ->> 'start_min', '') is not null then
    v_slot := 'custom'; v_basis := 'hours'; v_label := null;
  elsif nullif(p ->> 'slot', '') is not null then
    v_slot := (p ->> 'slot')::public.event_slot;
    select s.start_min, s.end_min, s.basis, s.label into v_start, v_end, v_basis, v_label from public.slot_times(p_tenant, v_slot) s;
    if not found then raise exception 'Unknown slot %', v_slot; end if;
  else
    raise exception 'Pick a time slot or a start and end time';
  end if;
  -- The hours the hall is actually needed. With a named slot they replace the slot's own times
  -- (the slot still decides the price basis); without one they are the booking's time.
  if nullif(p ->> 'start_min', '') is not null then
    v_start := (p ->> 'start_min')::int; v_end := nullif(p ->> 'end_min', '')::int;
    if v_end is null or v_start < 0 or v_end > 1440 or v_start >= v_end then raise exception 'Pick a start time before the end time'; end if;
    if v_end - v_start < 30 then raise exception 'A booking must be at least 30 minutes'; end if;
    if v_start % 15 <> 0 or v_end % 15 <> 0 then raise exception 'Times must be on the quarter hour'; end if;
    v_slot := 'custom';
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

  -- Charges collected at booking time.
  if v_ac > 0 then items := items || jsonb_build_array(jsonb_build_object('hall_id', null, 'description', 'AC charges', 'quantity', 1, 'unit_price', v_ac)); end if;
  if v_eb > 0 then items := items || jsonb_build_array(jsonb_build_object('hall_id', null, 'description', 'EB (electricity) charges', 'quantity', 1, 'unit_price', v_eb)); end if;

  for item in select * from jsonb_array_elements(items) loop
    sub := sub + round(coalesce((item ->> 'quantity')::numeric, 1) * (item ->> 'unit_price')::numeric, 2);
  end loop;
  if disc < 0 or disc > sub then raise exception 'Discount must be between 0 and the subtotal'; end if;
  tax := public.compute_tax(p_tenant, sub - disc);

  insert into public.bookings (tenant_id, booking_number, customer_id, enquiry_id, quotation_id, branch_id, event_date, slot,
       start_min, end_min, slot_label, event_type, guest_count, status, total_amount, currency, notes, created_by,
       referred_by, food_service, ac_charge, eb_charge, order_photo_path)
  values (p_tenant, public.next_doc_number(p_tenant, 'booking', t.booking_prefix), v_customer, v_enquiry, v_quote, v_branch,
       v_date, v_slot, v_start, v_end, v_label, p ->> 'event_type', v_pax, 'confirmed',
       (tax ->> 'total')::numeric, t.currency, p ->> 'notes', auth.uid(),
       v_ref, v_food, v_ac, v_eb, v_photo)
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
