-- Sign-in is by mobile number. public.users.phone becomes the login identifier: stored in
-- E.164 ("+919840011111") and unique. Accounts created by mobile get a placeholder auth email
-- (…@mobile.getrevvenue.invalid) because Supabase password login needs one.

-- Same rules as normalizePhone() in src/lib/phone.ts.
create or replace function public.normalize_phone(p text)
returns text language plpgsql immutable set search_path = public as $$
declare d text;
begin
  if p is null then return null; end if;
  d := regexp_replace(p, '\D', '', 'g');
  if btrim(p) like '+%' then null;
  elsif btrim(p) like '00%' then d := substr(d, 3);
  elsif length(d) = 11 and d like '0%' then d := '91' || substr(d, 2);
  elsif length(d) = 10 then d := '91' || d;
  end if;
  if length(d) < 8 or length(d) > 15 or d like '0%' then return null; end if;
  if d like '91%' and d !~ '^91[6-9][0-9]{9}$' then return null; end if;
  return '+' || d;
end $$;

-- Existing profiles: normalise what is there (unparseable numbers are cleared).
update public.users set phone = public.normalize_phone(phone) where phone is distinct from public.normalize_phone(phone);

create unique index users_phone_key on public.users (phone) where phone is not null;

create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.users (id, email, full_name, phone)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
          public.normalize_phone(new.raw_user_meta_data ->> 'phone'))
  on conflict (id) do nothing;
  return new;
end $$;

-- Lets a business owner/admin attach an existing platform user to their business by mobile.
create or replace function public.find_user_id_by_phone(p_phone text)
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.tenant_memberships m where m.user_id = auth.uid() and m.status = 'active'
                 and m.role_key in ('business_owner','business_admin')) then
    raise exception 'Only owners and admins can look up users' using errcode = '42501';
  end if;
  return (select id from public.users where phone = public.normalize_phone(p_phone));
end $$;
revoke execute on function public.find_user_id_by_phone(text) from public, anon;
grant execute on function public.find_user_id_by_phone(text) to authenticated;
