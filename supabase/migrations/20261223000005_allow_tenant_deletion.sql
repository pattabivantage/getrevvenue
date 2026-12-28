-- Allow a whole business (or a whole user) to be deleted.
-- Deleting a tenant or user cascades to tenant_memberships and other tenant rows. During that
-- cascade the parent row is already gone, so the "keep at least one owner" rule and the audit
-- log (which references the tenant) must stand aside. Normal membership changes are unaffected.

create or replace function public.memberships_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare owners int;
begin
  if tg_op = 'DELETE' and (
       not exists (select 1 from public.tenants t where t.id = old.tenant_id)
    or not exists (select 1 from public.users u where u.id = old.user_id)) then
    return old;  -- the business or the user itself is being deleted
  end if;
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

create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = public as $$
declare rec jsonb; act text; actor uuid;
begin
  rec := to_jsonb(coalesce(new, old));
  -- Cascaded delete of the whole tenant: nothing to audit against.
  if tg_op = 'DELETE' and not exists (select 1 from public.tenants t where t.id = (rec ->> 'tenant_id')::uuid) then
    return old;
  end if;
  act := lower(tg_op);
  if tg_op = 'UPDATE' and to_jsonb(new) ? 'status' and (to_jsonb(old) ->> 'status') is distinct from (to_jsonb(new) ->> 'status') then
    act := 'status:' || (to_jsonb(new) ->> 'status');
  end if;
  select id into actor from public.users where id = auth.uid();
  insert into public.audit_logs (tenant_id, actor_id, action, entity, entity_id, details)
  values ((rec ->> 'tenant_id')::uuid, actor, act, tg_table_name, (rec ->> 'id')::uuid,
          jsonb_strip_nulls(jsonb_build_object(
            'number', coalesce(rec ->> 'invoice_number', rec ->> 'booking_number', rec ->> 'quote_number'),
            'name', coalesce(rec ->> 'full_name', rec ->> 'name'),
            'amount', coalesce(rec ->> 'amount', rec ->> 'total'))));
  return coalesce(new, old);
end $$;

revoke execute on function public.memberships_guard() from public, anon;
revoke execute on function public.audit_row() from public, anon;
