-- Hosted Supabase projects no longer grant table access to the API roles automatically.
-- Grant it explicitly. Row Level Security (enabled and forced on every table) still decides
-- which rows each user can see or change. Anonymous visitors get no table access at all.
grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;

revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
