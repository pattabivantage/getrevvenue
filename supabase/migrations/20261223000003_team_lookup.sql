-- Lets a business owner/admin attach an existing platform user to their business by email.
create or replace function public.find_user_id_by_email(p_email text)
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.tenant_memberships m where m.user_id = auth.uid() and m.status = 'active'
                 and m.role_key in ('business_owner','business_admin')) then
    raise exception 'Only owners and admins can look up users' using errcode = '42501';
  end if;
  return (select id from public.users where lower(email) = lower(trim(p_email)));
end $$;
revoke execute on function public.find_user_id_by_email(text) from public, anon;
grant execute on function public.find_user_id_by_email(text) to authenticated;
