-- Forgot password, without email or SMS. A signed-out user asks for a reset with their mobile
-- number (request_password_reset). The owner or admin of a business they belong to, or the
-- platform super admin, sees the request and sets a temporary password for them. The new password
-- itself is set by the app server with the service role, only after can_reset_password() says yes.
create table if not exists public.password_reset_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users (id) on delete cascade,
  phone       text not null,
  status      text not null default 'open' check (status in ('open', 'done', 'dismissed')),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.users (id) on delete set null
);
create index if not exists password_reset_requests_user_idx on public.password_reset_requests (user_id, status);
create index if not exists password_reset_requests_phone_idx on public.password_reset_requests (phone, created_at desc);
-- At most one open request per person.
create unique index if not exists password_reset_requests_one_open on public.password_reset_requests (user_id) where status = 'open';

/**
 * Whether the signed-in user may set a new password for p_user:
 * the platform super admin for anyone; a business owner for any member of their business;
 * a business admin for any member of their business except owners. Never for a super admin
 * account unless the caller is one, and never for yourself (use Change password).
 */
create or replace function public.can_reset_password(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and p_user <> auth.uid() and (
    public.is_super_admin()
    or (
      not coalesce((select is_super_admin from public.users where id = p_user), false)
      and exists (
        select 1
        from public.tenant_memberships target
        join public.tenant_memberships me on me.tenant_id = target.tenant_id
        join public.tenants t on t.id = target.tenant_id
        where target.user_id = p_user
          and me.user_id = auth.uid() and me.status = 'active' and t.status = 'active'
          and (me.role_key = 'business_owner'
               or (me.role_key = 'business_admin' and target.role_key <> 'business_owner'))
      )
    )
  )
$$;
revoke execute on function public.can_reset_password(uuid) from public;
grant execute on function public.can_reset_password(uuid) to authenticated;

alter table public.password_reset_requests enable row level security;
alter table public.password_reset_requests force row level security;

drop policy if exists password_reset_requests_read on public.password_reset_requests;
create policy password_reset_requests_read on public.password_reset_requests for select to authenticated
  using (public.can_reset_password(user_id));
drop policy if exists password_reset_requests_update on public.password_reset_requests;
create policy password_reset_requests_update on public.password_reset_requests for update to authenticated
  using (public.can_reset_password(user_id)) with check (public.can_reset_password(user_id));
-- No insert or delete policy: requests come in through request_password_reset() only.
revoke all on public.password_reset_requests from anon;
revoke insert, delete on public.password_reset_requests from authenticated;

/**
 * Signed-out "Forgot password". Always returns without saying whether the number has an account.
 * Limits: 3 requests a day per number, 100 an hour site-wide.
 */
create or replace function public.request_password_reset(p_phone text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_phone text := public.normalize_phone(p_phone);
  v_user uuid;
begin
  if v_phone is null then raise exception 'Enter a valid mobile number'; end if;
  if (select count(*) from public.password_reset_requests where phone = v_phone and created_at > now() - interval '1 day') >= 3 then
    return; -- already asked; the request is waiting for an admin
  end if;
  if (select count(*) from public.password_reset_requests where created_at > now() - interval '1 hour') >= 100 then
    raise exception 'Too many requests right now. Please try again in a while.';
  end if;
  select id into v_user from public.users where phone = v_phone;
  if v_user is null then return; end if;
  insert into public.password_reset_requests (user_id, phone) values (v_user, v_phone)
  on conflict (user_id) where status = 'open' do nothing;
end $$;
revoke execute on function public.request_password_reset(text) from public;
grant execute on function public.request_password_reset(text) to anon, authenticated;
