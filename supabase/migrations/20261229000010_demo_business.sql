-- Demo businesses: a shared login for prospects to try the product.
-- AI features are off for them (cost, free-model quota, and visitors' pasted data), and the app
-- blocks password and team changes there so one visitor can't lock others out.
alter table public.tenants add column if not exists is_demo boolean not null default false;

-- Only the service role (scripts/seed-demo.ts) may set or clear the flag; a signed-in owner can't
-- switch a demo back into a normal business to re-enable AI.
create or replace function public.guard_tenant_is_demo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.is_demo is distinct from old.is_demo and coalesce(auth.role(), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin', 'service_role') then
    raise exception 'The demo flag can only be changed by the platform' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists tenants_guard_is_demo on public.tenants;
create trigger tenants_guard_is_demo before update of is_demo on public.tenants
  for each row execute function public.guard_tenant_is_demo();
