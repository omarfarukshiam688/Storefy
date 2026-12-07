-- 106_custom_domain_final_sql_corrections.sql

-- Preflight (run manually before applying):
-- SELECT id, normalized_hostname, hostname_type
-- FROM public.tenant_domains
-- WHERE NOT (
--   normalized_hostname = lower(normalized_hostname)
--   AND length(normalized_hostname) BETWEEN 4 AND 253
--   AND normalized_hostname ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?([.][a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$'
-- );
-- SELECT id, normalized_hostname, hostname_type
-- FROM public.tenant_domains
-- WHERE (hostname_type = 'www' AND normalized_hostname NOT LIKE 'www.%')
--    OR (hostname_type = 'apex' AND normalized_hostname LIKE 'www.%');

-- Rate limiter: tenant_id in advisory lock key and count filter.
create or replace function public.check_rate_limit(
  p_identifier text,
  p_action text,
  p_tenant_id uuid,
  p_max_requests integer,
  p_window_seconds integer
) returns table(allowed boolean, retry_after integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text;
  v_lock bigint;
  v_count integer;
  v_oldest timestamptz;
begin
  if p_identifier is null or length(btrim(p_identifier)) = 0 or length(p_identifier) > 256 then
    raise exception 'invalid identifier';
  end if;
  if p_action is null or length(btrim(p_action)) = 0 or length(p_action) > 64 then
    raise exception 'invalid action';
  end if;
  if p_tenant_id is null then
    raise exception 'invalid tenant_id';
  end if;
  if p_max_requests is null or p_max_requests < 1 or p_max_requests > 1000 then
    raise exception 'invalid max_requests';
  end if;
  if p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'invalid window_seconds';
  end if;

  v_key := p_tenant_id::text || ':' || p_identifier || ':' || p_action;
  v_lock := hashtext(v_key)::bigint;
  perform pg_advisory_xact_lock(v_lock);

  select count(*), min(created_at) into v_count, v_oldest
  from public.rate_limit_log
  where tenant_id = p_tenant_id
    and identifier = p_identifier
    and action = p_action
    and created_at > now() - (p_window_seconds || ' seconds')::interval;

  if v_count >= p_max_requests then
    return query select false, greatest(1, ceil(extract(epoch from (v_oldest + (p_window_seconds || ' seconds')::interval - now())))::integer);
    return;
  end if;

  insert into public.rate_limit_log (identifier, action, tenant_id) values (p_identifier, p_action, p_tenant_id);
  return query select true, 0;
end;
$$;

revoke all on function public.check_rate_limit(text,text,uuid,integer,integer) from public;
revoke all on function public.check_rate_limit(text,text,uuid,integer,integer) from anon;
revoke all on function public.check_rate_limit(text,text,uuid,integer,integer) from authenticated;
grant execute on function public.check_rate_limit(text,text,uuid,integer,integer) to service_role;

-- Cleanup permissions.
revoke all on function public.cleanup_rate_limit_log(interval) from public;
revoke all on function public.cleanup_rate_limit_log(interval) from anon;
revoke all on function public.cleanup_rate_limit_log(interval) from authenticated;
grant execute on function public.cleanup_rate_limit_log(interval) to service_role;

-- Hostname validation
alter table public.tenant_domains
  drop constraint if exists tenant_domains_hostname_strong_check;

alter table public.tenant_domains
  add constraint tenant_domains_hostname_strong_check
  check (
    normalized_hostname = lower(normalized_hostname)
    and length(normalized_hostname) between 4 and 253
    and position('.' in normalized_hostname) > 0
    and normalized_hostname ~
      '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?([.][a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$'
  );

-- hostname_type consistency.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tenant_domains_type_consistency_check'
      and conrelid = 'public.tenant_domains'::regclass
  ) then
    alter table public.tenant_domains
      add constraint tenant_domains_type_consistency_check
      check (
        (hostname_type = 'www' and normalized_hostname like 'www.%')
        or
        (hostname_type = 'apex' and normalized_hostname not like 'www.%')
      );
  end if;
end $$;

-- Post-migration verification (run manually):
-- SELECT conname FROM pg_constraint WHERE conrelid = 'public.tenant_domains'::regclass;
-- SELECT proname, proacl FROM pg_proc WHERE proname IN ('check_rate_limit','cleanup_rate_limit_log');
