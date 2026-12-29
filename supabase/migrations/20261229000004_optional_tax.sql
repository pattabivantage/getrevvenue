-- Tax (GST, VAT...) becomes optional per business. A business that is not registered for tax
-- switches it off: quotations and invoices then carry no tax lines and prices are charged as-is.
-- The configured components are kept, so switching tax back on restores them.
alter table public.tenants add column if not exists tax_enabled boolean not null default true;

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
  if not t.tax_enabled then
    return jsonb_build_object('taxable', p_net, 'tax_amount', 0, 'breakdown', '[]'::jsonb, 'total', p_net);
  end if;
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
revoke execute on function public.compute_tax(uuid, numeric) from public, anon, authenticated;

-- Businesses already set up with no tax components ("No tax") start with tax switched off,
-- and so does a new business created with the "No tax" system.
update public.tenants set tax_enabled = false where jsonb_array_length(tax_components) = 0;

create or replace function public.tenants_default_tax_enabled()
returns trigger language plpgsql set search_path = public as $$
begin
  if jsonb_array_length(coalesce(new.tax_components, '[]'::jsonb)) = 0 then new.tax_enabled := false; end if;
  return new;
end $$;
drop trigger if exists tenants_default_tax_enabled on public.tenants;
create trigger tenants_default_tax_enabled before insert on public.tenants
  for each row execute function public.tenants_default_tax_enabled();
