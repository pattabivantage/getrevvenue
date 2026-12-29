-- Platform admin edits a business after creating it: name, legal name, tax registration no., currency
-- (only while it has no invoices), timezone, language/number format and plan. platform_business() reads
-- the same fields plus the business owners, for the edit form on /admin.
-- Owner name and mobile are changed by the app server with the service role, after it has checked
-- that the caller is the platform admin and that the person is an owner of a business.

create or replace function public.platform_business(p_tenant uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Super admin only' using errcode = '42501'; end if;
  return (
    select jsonb_build_object(
      'id', t.id, 'name', t.name, 'currency', t.currency, 'timezone', t.timezone, 'locale', t.locale, 'plan', t.plan,
      'tax_registration_no', t.tax_registration_no,
      'legal_name', (select o.legal_name from public.organizations o where o.tenant_id = t.id order by o.created_at limit 1),
      'has_invoices', exists (select 1 from public.invoices i where i.tenant_id = t.id),
      'owners', (select coalesce(jsonb_agg(jsonb_build_object('user_id', u.id, 'full_name', u.full_name, 'phone', u.phone, 'email', u.email,
                    'status', m.status) order by m.created_at), '[]'::jsonb)
                 from public.tenant_memberships m join public.users u on u.id = m.user_id
                 where m.tenant_id = t.id and m.role_key = 'business_owner'))
    from public.tenants t where t.id = p_tenant);
end $$;
revoke execute on function public.platform_business(uuid) from public, anon;
grant execute on function public.platform_business(uuid) to authenticated;

create or replace function public.platform_update_business(p_tenant uuid, p jsonb)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  t public.tenants;
  v_name text := trim(coalesce(p ->> 'name', ''));
  v_currency text := upper(trim(coalesce(p ->> 'currency', '')));
  v_timezone text := trim(coalesce(p ->> 'timezone', ''));
  v_legal text := nullif(trim(coalesce(p ->> 'legal_name', '')), '');
  v_tax_id text := nullif(trim(coalesce(p ->> 'tax_registration_no', '')), '');
  v_plan text := coalesce(nullif(p ->> 'plan', ''), 'trial');
begin
  if not public.is_super_admin() then raise exception 'Super admin only' using errcode = '42501'; end if;
  select * into t from public.tenants where id = p_tenant for update;
  if not found then raise exception 'Business not found'; end if;
  if length(v_name) < 2 or length(v_name) > 120 then raise exception 'Business name must be 2 to 120 characters'; end if;
  if v_currency !~ '^[A-Z]{3}$' then raise exception 'Currency must be a 3-letter ISO code'; end if;
  if v_currency <> t.currency and exists (select 1 from public.invoices i where i.tenant_id = p_tenant) then
    raise exception 'The currency can''t change once the business has invoices';
  end if;
  if not exists (select 1 from pg_timezone_names where name = v_timezone) then raise exception 'Unknown timezone %', v_timezone; end if;
  if v_plan not in ('trial', 'single', 'growth', 'enterprise') then raise exception 'Unknown plan %', v_plan; end if;
  if length(v_legal) > 300 or length(v_tax_id) > 300 then raise exception 'Legal name and tax number must be 300 characters or less'; end if;

  update public.tenants set name = v_name, currency = v_currency, timezone = v_timezone,
         locale = coalesce(nullif(trim(p ->> 'locale'), ''), locale), plan = v_plan, tax_registration_no = v_tax_id,
         updated_at = now()
   where id = p_tenant;
  if exists (select 1 from public.organizations o where o.tenant_id = p_tenant) then
    update public.organizations set legal_name = coalesce(v_legal, v_name), tax_id = v_tax_id
     where id = (select o.id from public.organizations o where o.tenant_id = p_tenant order by o.created_at limit 1);
  else
    insert into public.organizations (tenant_id, legal_name, tax_id) values (p_tenant, coalesce(v_legal, v_name), v_tax_id);
  end if;
end $$;
revoke execute on function public.platform_update_business(uuid, jsonb) from public, anon;
grant execute on function public.platform_update_business(uuid, jsonb) to authenticated;
