-- 104_rate_limit_atomicity_and_db_hardening.sql

-- Atomic rate limiter with advisory lock per key.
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
  if p_max_requests is null or p_max_requests < 1 or p_max_requests > 1000 then
    raise exception 'invalid max_requests';
  end if;
  if p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'invalid window_seconds';
  end if;

  v_key := p_identifier || ':' || p_action;
  v_lock := hashtext(v_key)::bigint;
  perform pg_advisory_xact_lock(v_lock);

  select count(*), min(created_at) into v_count, v_oldest
  from public.rate_limit_log
  where identifier = p_identifier and action = p_action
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

-- Migration 100 hardening: preserve hostname reservations on tenant deletion.
alter table public.tenant_domains
  drop constraint if exists tenant_domains_tenant_id_fkey;
alter table public.tenant_domains
  add constraint tenant_domains_tenant_id_fkey
  foreign key (tenant_id) references public.tenants(id) on delete restrict;

-- Hostname format validation at DB level.
alter table public.tenant_domains
  add constraint tenant_domains_hostname_format
  check (normalized_hostname ~ '^[a-z0-9][a-z0-9.-]*[a-z0-9]$');

-- Cleanup hardening
create or replace function public.cleanup_rate_limit_log(p_retention interval default interval '1 day')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  if p_retention is null or p_retention < interval '1 minute' then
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
