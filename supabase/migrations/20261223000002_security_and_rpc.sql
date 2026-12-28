-- =====================================================================
-- Row Level Security, helper functions and transactional RPCs
-- =====================================================================

-- ---------------------------------------------------------------------
-- Auth helpers. SECURITY DEFINER so policies can consult memberships
-- without recursive RLS evaluation. They only ever look at auth.uid().
-- ---------------------------------------------------------------------
create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_super_admin from public.users where id = auth.uid()), false)
$$;

create or replace function public.is_member(p_tenant uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.tenant_memberships m
    join public.tenants t on t.id = m.tenant_id
    where m.tenant_id = p_tenant and m.user_id = auth.uid()
      and m.status = 'active' and t.status = 'active'
  )
$$;

create or replace function public.has_role(p_tenant uuid, p_roles text[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.tenant_memberships m
    join public.tenants t on t.id = m.tenant_id
    where m.tenant_id = p_tenant and m.user_id = auth.uid()
      and m.status = 'active' and t.status = 'active'
      and m.role_key = any (p_roles)
  )
$$;

-- Role groups (kept in SQL so policies and RPCs agree)
create or replace function public.roles_admin()   returns text[] language sql immutable as $$ select array['business_owner','business_admin'] $$;
create or replace function public.roles_manage()  returns text[] language sql immutable as $$ select array['business_owner','business_admin','branch_manager'] $$;
create or replace function public.roles_sales()   returns text[] language sql immutable as $$ select array['business_owner','business_admin','branch_manager','sales_manager','sales_executive'] $$;
create or replace function public.roles_finance() returns text[] language sql immutable as $$ select array['business_owner','business_admin','branch_manager','accountant'] $$;
create or replace function public.roles_billing() returns text[] language sql immutable as $$ select array['business_owner','business_admin','branch_manager','sales_manager','sales_executive','accountant'] $$;

create or replace function public.assert_role(p_tenant uuid, p_roles text[])
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if not public.has_role(p_tenant, p_roles) then
    raise exception 'You do not have permission to perform this action' using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Profile row for each auth user
-- ---------------------------------------------------------------------
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.users (id, email, full_name, phone)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
          new.raw_user_meta_data ->> 'phone')
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ---------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['roles','users','tenants','tenant_memberships','tenant_counters','organizations',
    'branches','venues','halls','customers','leads','enquiries','lead_activities','quotations','quotation_items',
    'bookings','booking_halls','booking_holds','invoices','invoice_items','payments',
    'ai_conversations','ai_messages','audit_logs']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- roles: readable by any signed-in user
create policy roles_read on public.roles for select to authenticated using (true);

-- users: yourself, colleagues in shared tenants, or super admin
create policy users_read on public.users for select to authenticated using (
  id = auth.uid() or public.is_super_admin() or exists (
    select 1 from public.tenant_memberships mine
    join public.tenant_memberships theirs on theirs.tenant_id = mine.tenant_id
    where mine.user_id = auth.uid() and mine.status = 'active' and theirs.user_id = public.users.id
  ));
create policy users_update_self on public.users for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and is_super_admin = (select u.is_super_admin from public.users u where u.id = auth.uid()));

-- tenants
create policy tenants_read on public.tenants for select to authenticated
  using (public.is_member(id) or public.is_super_admin());
create policy tenants_update on public.tenants for update to authenticated
  using (public.has_role(id, public.roles_admin())) with check (public.has_role(id, public.roles_admin()));
create policy tenants_platform_update on public.tenants for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

-- memberships
create policy memberships_read on public.tenant_memberships for select to authenticated
  using (user_id = auth.uid() or public.is_member(tenant_id) or public.is_super_admin());
create policy memberships_write on public.tenant_memberships for all to authenticated
  using (public.has_role(tenant_id, public.roles_admin()))
  with check (public.has_role(tenant_id, public.roles_admin()));

-- Guard: only an owner can grant/revoke the owner role; never remove the last owner.
create or replace function public.memberships_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare owners int;
begin
  if (tg_op in ('INSERT','UPDATE') and new.role_key = 'business_owner')
     or (tg_op in ('UPDATE','DELETE') and old.role_key = 'business_owner') then
    if auth.uid() is not null
       and exists (select 1 from public.tenant_memberships x where x.tenant_id = coalesce(new.tenant_id, old.tenant_id) and x.role_key = 'business_owner')
       and not public.has_role(coalesce(new.tenant_id, old.tenant_id), array['business_owner']) then
      raise exception 'Only a business owner can change owner memberships';
    end if;
  end if;
  if tg_op in ('UPDATE','DELETE') and old.role_key = 'business_owner' then
    select count(*) into owners from public.tenant_memberships
     where tenant_id = old.tenant_id and role_key = 'business_owner' and status = 'active' and id <> old.id;
    if owners = 0 and (tg_op = 'DELETE' or new.role_key <> 'business_owner' or new.status <> 'active') then
      raise exception 'A business must keep at least one active owner';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger memberships_guard before insert or update or delete on public.tenant_memberships
  for each row execute function public.memberships_guard();

-- Generic tenant table policies:
--   read: any active member; write: the given role group.
create or replace function public._tenant_policies(p_table text, p_write_roles text)
returns void language plpgsql as $$
begin
  execute format('create policy %1$s_read on public.%1$I for select to authenticated using (public.is_member(tenant_id))', p_table);
  if p_write_roles is not null then
    execute format('create policy %1$s_insert on public.%1$I for insert to authenticated with check (public.has_role(tenant_id, public.%2$s()))', p_table, p_write_roles);
    execute format('create policy %1$s_update on public.%1$I for update to authenticated using (public.has_role(tenant_id, public.%2$s())) with check (public.has_role(tenant_id, public.%2$s()))', p_table, p_write_roles);
    execute format('create policy %1$s_delete on public.%1$I for delete to authenticated using (public.has_role(tenant_id, public.%2$s()))', p_table, p_write_roles);
  end if;
end $$;

select public._tenant_policies('organizations',   'roles_admin');
select public._tenant_policies('branches',        'roles_admin');
select public._tenant_policies('venues',          'roles_manage');
select public._tenant_policies('halls',           'roles_manage');
select public._tenant_policies('customers',       'roles_sales');
select public._tenant_policies('leads',           'roles_sales');
select public._tenant_policies('enquiries',       'roles_sales');
select public._tenant_policies('lead_activities', 'roles_sales');
-- Quotations: created through save_quotation(); status updates allowed for sales.
select public._tenant_policies('quotations',      null);
create policy quotations_update on public.quotations for update to authenticated
  using (public.has_role(tenant_id, public.roles_sales())) with check (public.has_role(tenant_id, public.roles_sales()));
select public._tenant_policies('quotation_items', null);
-- Bookings / holds / billing: written only through the transactional RPCs below.
select public._tenant_policies('bookings',        null);
create policy bookings_update_notes on public.bookings for update to authenticated
  using (public.has_role(tenant_id, public.roles_sales())) with check (public.has_role(tenant_id, public.roles_sales()));
select public._tenant_policies('booking_halls',   null);
select public._tenant_policies('booking_holds',   null);
select public._tenant_policies('invoices',        null);
select public._tenant_policies('invoice_items',   null);
select public._tenant_policies('payments',        null);
drop function public._tenant_policies(text, text);

-- AI: a user sees only their own conversations, inside tenants they belong to.
create policy ai_conv_rw on public.ai_conversations for all to authenticated
  using (user_id = auth.uid() and public.is_member(tenant_id))
  with check (user_id = auth.uid() and public.is_member(tenant_id));
create policy ai_msg_rw on public.ai_messages for all to authenticated
  using (public.is_member(tenant_id) and exists (
    select 1 from public.ai_conversations c where c.id = conversation_id and c.user_id = auth.uid()))
  with check (public.is_member(tenant_id) and exists (
    select 1 from public.ai_conversations c where c.id = conversation_id and c.user_id = auth.uid() and c.tenant_id = ai_messages.tenant_id));

-- Audit: admins read; rows are written by triggers.
create policy audit_read on public.audit_logs for select to authenticated
  using (public.has_role(tenant_id, public.roles_admin()) or public.is_super_admin());

-- ---------------------------------------------------------------------
-- Audit trigger
-- ---------------------------------------------------------------------
create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = public as $$
declare rec jsonb; act text;
begin
  rec := to_jsonb(coalesce(new, old));
  act := lower(tg_op);
  if tg_op = 'UPDATE' and to_jsonb(new) ? 'status' and (to_jsonb(old) ->> 'status') is distinct from (to_jsonb(new) ->> 'status') then
    act := 'status:' || (to_jsonb(new) ->> 'status');
  end if;
  insert into public.audit_logs (tenant_id, actor_id, action, entity, entity_id, details)
  values ((rec ->> 'tenant_id')::uuid, auth.uid(), act, tg_table_name, (rec ->> 'id')::uuid,
          jsonb_strip_nulls(jsonb_build_object(
            'number', coalesce(rec ->> 'invoice_number', rec ->> 'booking_number', rec ->> 'quote_number'),
            'name', coalesce(rec ->> 'full_name', rec ->> 'name'),
            'amount', coalesce(rec ->> 'amount', rec ->> 'total'))));
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['branches','venues','halls','customers','enquiries','quotations','bookings','invoices','payments','tenant_memberships']
  loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I
                    for each row execute function public.audit_row()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------
create or replace function public.next_doc_number(p_tenant uuid, p_kind text, p_prefix text)
returns text language plpgsql security definer set search_path = public as $$
declare v bigint;
begin
  insert into public.tenant_counters (tenant_id, kind, value) values (p_tenant, p_kind, 1)
  on conflict (tenant_id, kind) do update set value = public.tenant_counters.value + 1
  returning value into v;
  return p_prefix || '-' || to_char(now(), 'YY') || lpad(v::text, 5, '0');
end $$;
revoke execute on function public.next_doc_number(uuid, text, text) from public, anon, authenticated;

-- Tax computation driven by tenant configuration (GST, VAT, sales tax...).
create or replace function public.compute_tax(p_tenant uuid, p_net numeric)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  t public.tenants;
  total_rate numeric := 0;
  comp jsonb;
  base numeric;
  tax_total numeric := 0;
  breakdown jsonb := '[]'::jsonb;
  amt numeric;
begin
  select * into t from public.tenants where id = p_tenant;
  select coalesce(sum((c ->> 'rate')::numeric), 0) into total_rate from jsonb_array_elements(t.tax_components) c;
  base := case when t.prices_include_tax then round(p_net / (1 + total_rate / 100), 2) else p_net end;
  for comp in select * from jsonb_array_elements(t.tax_components) loop
    amt := round(base * (comp ->> 'rate')::numeric / 100, 2);
    tax_total := tax_total + amt;
    breakdown := breakdown || jsonb_build_object('name', comp ->> 'name', 'rate', (comp ->> 'rate')::numeric, 'amount', amt);
  end loop;
  return jsonb_build_object(
    'taxable', base,
    'tax_amount', tax_total,
    'breakdown', breakdown,
    'total', case when t.prices_include_tax then p_net else base + tax_total end);
end $$;

-- ---------------------------------------------------------------------
-- Onboarding: create a business and make the caller its owner
-- ---------------------------------------------------------------------
create or replace function public.create_tenant(
  p_name text, p_currency text default 'INR', p_timezone text default 'Asia/Kolkata',
  p_locale text default 'en-IN', p_tax_label text default 'GST',
  p_tax_components jsonb default '[{"name":"CGST","rate":9},{"name":"SGST","rate":9}]'::jsonb,
  p_legal_name text default null, p_tax_id text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare tid uuid; base_slug text;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if p_name is null or length(trim(p_name)) < 2 then raise exception 'Business name is required'; end if;
  if p_currency !~ '^[A-Z]{3}$' then raise exception 'Currency must be a 3-letter ISO code'; end if;
  if not exists (select 1 from pg_timezone_names where name = p_timezone) then raise exception 'Unknown timezone %', p_timezone; end if;
  if jsonb_typeof(p_tax_components) <> 'array' then raise exception 'Tax components must be a list'; end if;
  base_slug := trim(both '-' from regexp_replace(lower(p_name), '[^a-z0-9]+', '-', 'g'));
  insert into public.tenants (name, slug, currency, timezone, locale, tax_label, tax_components, tax_registration_no, created_by)
  values (trim(p_name), base_slug || '-' || substr(gen_random_uuid()::text, 1, 6), p_currency, p_timezone, p_locale,
          p_tax_label, p_tax_components, p_tax_id, auth.uid())
  returning id into tid;
  insert into public.tenant_memberships (tenant_id, user_id, role_key) values (tid, auth.uid(), 'business_owner');
  insert into public.organizations (tenant_id, legal_name, tax_id) values (tid, coalesce(p_legal_name, trim(p_name)), p_tax_id);
  return tid;
end $$;

-- ---------------------------------------------------------------------
-- Availability
-- ---------------------------------------------------------------------
create or replace function public.check_hall_availability(
  p_tenant uuid, p_date date, p_slot public.event_slot,
  p_branch uuid default null, p_ignore_enquiry uuid default null)
returns table (
  hall_id uuid, hall_name text, venue_name text, branch_id uuid, branch_name text,
  capacity_seated int, capacity_floating int, price numeric, available boolean, conflict text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_member(p_tenant) then raise exception 'Not a member of this business' using errcode = '42501'; end if;
  return query
  select h.id, h.name, v.name, b.id, b.name, h.capacity_seated, h.capacity_floating,
         case when p_slot = 'full_day' then h.price_full_day else h.price_half_day end,
         (bk.booking_number is null and hd.id is null),
         case
           when bk.booking_number is not null then 'Booked (' || bk.booking_number || ', ' || bk.slot::text || ')'
           when hd.id is not null then 'On hold until ' || to_char(hd.expires_at at time zone t.timezone, 'DD Mon HH24:MI')
         end
  from public.halls h
  join public.venues v on v.id = h.venue_id
  join public.branches b on b.id = h.branch_id
  join public.tenants t on t.id = h.tenant_id
  left join lateral (
    select bo.booking_number, bh.slot from public.booking_halls bh
    join public.bookings bo on bo.id = bh.booking_id
    where bh.hall_id = h.id and bh.event_date = p_date and bh.is_active
      and bh.slot_span && public.slot_range(p_slot)
    limit 1) bk on true
  left join lateral (
    select ho.id, ho.expires_at from public.booking_holds ho
    where ho.hall_id = h.id and ho.event_date = p_date and ho.status = 'active' and ho.expires_at > now()
      and public.slot_range(ho.slot) && public.slot_range(p_slot)
      and (p_ignore_enquiry is null or ho.enquiry_id is distinct from p_ignore_enquiry)
    limit 1) hd on true
  where h.tenant_id = p_tenant and h.is_active and v.is_active and b.is_active
    and (p_branch is null or h.branch_id = p_branch)
  order by b.name, v.name, h.name;
end $$;

-- Temporary hold on a hall/date/slot.
create or replace function public.place_hold(
  p_tenant uuid, p_hall uuid, p_date date, p_slot public.event_slot,
  p_customer uuid default null, p_enquiry uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid; ok boolean; mins int;
begin
  perform public.assert_role(p_tenant, public.roles_sales());
  perform pg_advisory_xact_lock(hashtextextended(p_hall::text || p_date::text, 0));
  select a.available into ok from public.check_hall_availability(p_tenant, p_date, p_slot, null, p_enquiry) a where a.hall_id = p_hall;
  if ok is null then raise exception 'Hall not found'; end if;
  if not ok then raise exception 'Hall is not available for that date and slot'; end if;
  select hold_minutes into mins from public.tenants where id = p_tenant;
  insert into public.booking_holds (tenant_id, hall_id, event_date, slot, customer_id, enquiry_id, expires_at, created_by)
  values (p_tenant, p_hall, p_date, p_slot, p_customer, p_enquiry, now() + make_interval(mins => mins), auth.uid())
  returning id into hid;
  return hid;
end $$;

create or replace function public.release_hold(p_tenant uuid, p_hold uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_role(p_tenant, public.roles_sales());
  update public.booking_holds set status = 'released' where id = p_hold and tenant_id = p_tenant and status = 'active';
end $$;

-- ---------------------------------------------------------------------
-- Quotations (also the approval path for AI-drafted quotes)
-- payload: {customer_id, enquiry_id?, lead_id?, branch_id, event_date?, slot?, discount?, valid_until?,
--           notes?, status?, ai_generated?, items:[{hall_id?, description, quantity, unit_price}]}
-- ---------------------------------------------------------------------
create or replace function public.save_quotation(p_tenant uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  t public.tenants; qid uuid; item jsonb; i int := 0;
  sub numeric := 0; disc numeric := coalesce((p ->> 'discount')::numeric, 0); tax jsonb;
begin
  perform public.assert_role(p_tenant, public.roles_sales());
  select * into t from public.tenants where id = p_tenant;
  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') = 0 then
    raise exception 'A quotation needs at least one line item';
  end if;
  for item in select * from jsonb_array_elements(p -> 'items') loop
    if coalesce(trim(item ->> 'description'), '') = '' then raise exception 'Every line item needs a description'; end if;
    if (item ->> 'unit_price')::numeric < 0 or coalesce((item ->> 'quantity')::numeric, 1) <= 0 then
      raise exception 'Line items need a positive quantity and a non-negative price';
    end if;
    sub := sub + round(coalesce((item ->> 'quantity')::numeric, 1) * (item ->> 'unit_price')::numeric, 2);
  end loop;
  if disc < 0 or disc > sub then raise exception 'Discount must be between 0 and the subtotal'; end if;
  tax := public.compute_tax(p_tenant, sub - disc);

  insert into public.quotations (tenant_id, quote_number, customer_id, enquiry_id, lead_id, branch_id, event_date, slot,
      status, subtotal, discount, tax_amount, tax_breakdown, total, currency, valid_until, notes, ai_generated,
      approved_by, approved_at, created_by)
  values (p_tenant, public.next_doc_number(p_tenant, 'quotation', t.quotation_prefix),
      (p ->> 'customer_id')::uuid, nullif(p ->> 'enquiry_id', '')::uuid, nullif(p ->> 'lead_id', '')::uuid,
      (p ->> 'branch_id')::uuid, nullif(p ->> 'event_date', '')::date, nullif(p ->> 'slot', '')::public.event_slot,
      coalesce(nullif(p ->> 'status', '')::public.quotation_status, 'draft'),
      sub, disc, (tax ->> 'tax_amount')::numeric, tax -> 'breakdown', (tax ->> 'total')::numeric, t.currency,
      coalesce(nullif(p ->> 'valid_until', '')::date, current_date + 14), p ->> 'notes',
      coalesce((p ->> 'ai_generated')::boolean, false),
      -- Saving IS the human approval: this function is only reachable from an explicit user action.
      case when coalesce((p ->> 'ai_generated')::boolean, false) then auth.uid() end,
      case when coalesce((p ->> 'ai_generated')::boolean, false) then now() end,
      auth.uid())
  returning id into qid;

  for item in select * from jsonb_array_elements(p -> 'items') loop
    insert into public.quotation_items (tenant_id, quotation_id, hall_id, description, quantity, unit_price, sort_order)
    values (p_tenant, qid, nullif(item ->> 'hall_id', '')::uuid, trim(item ->> 'description'),
            coalesce((item ->> 'quantity')::numeric, 1), (item ->> 'unit_price')::numeric, i);
    i := i + 1;
  end loop;

  if nullif(p ->> 'enquiry_id', '') is not null then
    update public.enquiries set status = 'quoted' where id = (p ->> 'enquiry_id')::uuid and tenant_id = p_tenant and status = 'open';
  end if;
  if nullif(p ->> 'lead_id', '') is not null then
    update public.leads set status = 'proposal' where id = (p ->> 'lead_id')::uuid and tenant_id = p_tenant and status in ('new','contacted','qualified');
  end if;
  return qid;
end $$;

-- ---------------------------------------------------------------------
-- Booking confirmation + invoice generation, in ONE transaction.
-- payload: {customer_id, hall_ids:[..], event_date, slot, enquiry_id?, quotation_id?, event_type?,
--           guest_count?, discount?, notes?, due_days?, items?:[{hall_id?,description,quantity,unit_price}]}
-- Double booking is prevented by (1) an advisory lock per hall+date, (2) an explicit
-- availability check including holds, and (3) the booking_halls exclusion constraint.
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
  hall uuid; halls uuid[];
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

  -- Hall rows must belong to this tenant and share one branch.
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

  -- Serialize concurrent attempts on the same hall/date (sorted order avoids deadlocks).
  foreach hall in array halls loop
    perform pg_advisory_xact_lock(hashtextextended(hall::text || v_date::text, 0));
  end loop;

  select a.hall_name, a.conflict into bad
  from public.check_hall_availability(p_tenant, v_date, v_slot, null, v_enquiry) a
  where a.hall_id = any (halls) and not a.available limit 1;
  if found then
    raise exception '% is not available: %', bad.hall_name, bad.conflict using errcode = '23P01';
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
             'description', h.name || ' hire – ' || replace(v_slot::text, '_', ' ') || ' (' || to_char(v_date, 'DD Mon YYYY') || ')',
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
      insert into public.booking_halls (tenant_id, booking_id, hall_id, event_date, slot)
      values (p_tenant, bid, hall, v_date, v_slot);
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

create or replace function public.cancel_booking(p_tenant uuid, p_booking uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_role(p_tenant, public.roles_manage() || array['sales_manager']);
  update public.bookings set status = 'cancelled', cancelled_at = now(),
         notes = concat_ws(E'\n', notes, 'Cancelled: ' || coalesce(p_reason, 'no reason given'))
   where id = p_booking and tenant_id = p_tenant and status <> 'cancelled';
  if not found then raise exception 'Booking not found or already cancelled'; end if;
  update public.booking_halls set is_active = false where booking_id = p_booking and tenant_id = p_tenant;
  update public.invoices set status = 'void' where booking_id = p_booking and tenant_id = p_tenant and amount_paid = 0;
end $$;

-- ---------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------
create or replace function public.record_payment(
  p_tenant uuid, p_invoice uuid, p_amount numeric, p_method public.payment_method,
  p_reference text default null, p_paid_at timestamptz default now(), p_notes text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare inv public.invoices; pid uuid; balance numeric;
begin
  perform public.assert_role(p_tenant, public.roles_billing());
  select * into inv from public.invoices where id = p_invoice and tenant_id = p_tenant for update;
  if not found then raise exception 'Invoice not found'; end if;
  if inv.status in ('void', 'draft') then raise exception 'Cannot record a payment on a % invoice', inv.status; end if;
  balance := inv.total - inv.amount_paid;
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be greater than zero'; end if;
  if p_amount > balance then raise exception 'Amount exceeds the outstanding balance of %', balance; end if;
  if p_paid_at > now() + interval '1 day' then raise exception 'Payment date cannot be in the future'; end if;

  insert into public.payments (tenant_id, invoice_id, customer_id, amount, method, reference, paid_at, notes, recorded_by)
  values (p_tenant, p_invoice, inv.customer_id, p_amount, p_method, nullif(trim(p_reference), ''), p_paid_at, p_notes, auth.uid())
  returning id into pid;

  update public.invoices set amount_paid = amount_paid + p_amount,
         status = case when amount_paid + p_amount >= total then 'paid'::public.invoice_status else 'partially_paid'::public.invoice_status end
   where id = p_invoice;
  return pid;
end $$;

-- ---------------------------------------------------------------------
-- Dashboard metrics (SECURITY INVOKER: RLS applies to every read)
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
  select count(*) into active_halls from public.halls where tenant_id = p_tenant and is_active and (p_branch is null or branch_id = p_branch);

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
                        select jsonb_build_object('hall', h.name, 'bookings', count(bh.id)) x
                        from public.halls h left join public.booking_halls bh on bh.hall_id = h.id and bh.is_active
                          and bh.event_date >= today - 180
                        where h.tenant_id = p_tenant and h.is_active and (p_branch is null or h.branch_id = p_branch)
                        group by h.id, h.name) s),
    'upcoming_events', (select coalesce(jsonb_agg(x order by x ->> 'event_date'), '[]'::jsonb) from (
                        select jsonb_build_object('id', b.id, 'booking_number', b.booking_number, 'event_date', b.event_date,
                          'slot', b.slot, 'event_type', b.event_type, 'customer', c.full_name,
                          'halls', (select string_agg(h.name, ', ') from public.booking_halls bh join public.halls h on h.id = bh.hall_id where bh.booking_id = b.id)) x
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

-- ---------------------------------------------------------------------
-- Platform (super admin) overview
-- ---------------------------------------------------------------------
create or replace function public.platform_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Super admin only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'tenants', (select count(*) from public.tenants),
    'active_tenants', (select count(*) from public.tenants where status = 'active'),
    'users', (select count(*) from public.users),
    'halls', (select count(*) from public.halls),
    'bookings', (select count(*) from public.bookings where status <> 'cancelled'),
    'gmv', (select coalesce(sum(amount), 0) from public.payments),
    'tenant_list', (select coalesce(jsonb_agg(x order by x ->> 'created_at' desc), '[]'::jsonb) from (
       select jsonb_build_object('id', t.id, 'name', t.name, 'plan', t.plan, 'status', t.status, 'currency', t.currency,
         'created_at', t.created_at,
         'members', (select count(*) from public.tenant_memberships m where m.tenant_id = t.id),
         'branches', (select count(*) from public.branches b where b.tenant_id = t.id),
         'halls', (select count(*) from public.halls h where h.tenant_id = t.id),
         'bookings', (select count(*) from public.bookings b where b.tenant_id = t.id and b.status <> 'cancelled'),
         'collected', (select coalesce(sum(amount), 0) from public.payments p where p.tenant_id = t.id)) x
       from public.tenants t) s));
end $$;

-- Lock down function execution to signed-in users; internal helpers stay private.
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.next_doc_number(uuid, text, text) from authenticated;
revoke execute on function public.compute_tax(uuid, numeric) from authenticated;
