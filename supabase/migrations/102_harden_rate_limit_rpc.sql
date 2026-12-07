-- 102_harden_rate_limit_rpc.sql
-- Forward-only hardening. Replaces check_rate_limit with safe search_path.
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
  v_count integer;
  v_oldest timestamptz;
begin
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
grant execute on function public.check_rate_limit(text,text,uuid,integer,integer) to authenticated, service_role;
