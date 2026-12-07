-- 103_rate_limit_cleanup.sql
-- Safe cleanup helper. Schedule externally (pg_cron or Supabase scheduled function).
-- Does not remove active windows younger than the supplied retention.
create or replace function public.cleanup_rate_limit_log(p_retention interval default interval '1 day')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from public.rate_limit_log
  where created_at < now() - p_retention;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.cleanup_rate_limit_log(interval) from public;
grant execute on function public.cleanup_rate_limit_log(interval) to service_role;
