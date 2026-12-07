-- 105_final_sql_corrections.sql

-- Stronger hostname validation at DB level.
alter table public.tenant_domains
  add constraint tenant_domains_hostname_strong_check
  check (
    normalized_hostname = lower(normalized_hostname)
    and length(normalized_hostname) between 4 and 253
    and normalized_hostname ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$'
    and (normalized_hostname ~ '^[^.]+\.[^.]+$' or normalized_hostname ~ '^www\.[^.]+\.[^.]+$')
  );

-- Cleanup hardening: max 30 days retention.
create or replace function public.cleanup_rate_limit_log(p_retention interval default interval '1 day')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  if p_retention is null or p_retention < interval '1 minute' or p_retention > interval '30 days' then
    raise exception 'invalid retention';
  end if;
  delete from public.rate_limit_log
  where created_at < now() - p_retention;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.cleanup_rate_limit_log(interval) from public;
grant execute on function public.cleanup_rate_limit_log(interval) to service_role;
