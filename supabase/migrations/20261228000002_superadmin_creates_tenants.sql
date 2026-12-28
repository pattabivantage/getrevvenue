-- No self sign-up: only a platform super admin creates a business, and names its owner.
-- The owner then adds the rest of the team (tenant_memberships policies, unchanged).
drop function if exists public.create_tenant(text, text, text, text, text, jsonb, text, text);

create or replace function public.create_tenant(
  p_owner uuid, p_name text, p_currency text default 'INR', p_timezone text default 'Asia/Kolkata',
  p_locale text default 'en-IN', p_tax_label text default 'GST',
  p_tax_components jsonb default '[{"name":"CGST","rate":9},{"name":"SGST","rate":9}]'::jsonb,
  p_legal_name text default null, p_tax_id text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare tid uuid; base_slug text;
begin
  if not public.is_super_admin() then raise exception 'Only the platform administrator can create a business' using errcode = '42501'; end if;
  if not exists (select 1 from public.users where id = p_owner) then raise exception 'Owner account not found'; end if;
  if p_name is null or length(trim(p_name)) < 2 then raise exception 'Business name is required'; end if;
  if p_currency !~ '^[A-Z]{3}$' then raise exception 'Currency must be a 3-letter ISO code'; end if;
  if not exists (select 1 from pg_timezone_names where name = p_timezone) then raise exception 'Unknown timezone %', p_timezone; end if;
  if jsonb_typeof(p_tax_components) <> 'array' then raise exception 'Tax components must be a list'; end if;
  base_slug := trim(both '-' from regexp_replace(lower(p_name), '[^a-z0-9]+', '-', 'g'));
  insert into public.tenants (name, slug, currency, timezone, locale, tax_label, tax_components, tax_registration_no, created_by)
  values (trim(p_name), base_slug || '-' || substr(gen_random_uuid()::text, 1, 6), p_currency, p_timezone, p_locale,
          p_tax_label, p_tax_components, p_tax_id, auth.uid())
  returning id into tid;
  insert into public.tenant_memberships (tenant_id, user_id, role_key) values (tid, p_owner, 'business_owner');
  insert into public.organizations (tenant_id, legal_name, tax_id) values (tid, coalesce(p_legal_name, trim(p_name)), p_tax_id);
  return tid;
end $$;
revoke execute on function public.create_tenant(uuid, text, text, text, text, text, jsonb, text, text) from public, anon;
grant execute on function public.create_tenant(uuid, text, text, text, text, text, jsonb, text, text) to authenticated;

-- Super admins look up an existing owner by mobile (team admins use find_user_id_by_phone).
create or replace function public.platform_find_user_by_phone(p_phone text)
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Super admin only' using errcode = '42501'; end if;
  return (select id from public.users where phone = public.normalize_phone(p_phone));
end $$;
revoke execute on function public.platform_find_user_by_phone(text) from public, anon;
grant execute on function public.platform_find_user_by_phone(text) to authenticated;
