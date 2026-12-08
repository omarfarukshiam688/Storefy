-- 108_set_primary_domain_rpc.sql
-- Atomic primary domain update to prevent race conditions.
-- NOT applied to Production by this task. Apply manually via Supabase Dashboard.

create or replace function public.set_primary_domain(
  p_tenant_id uuid,
  p_domain_id uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_tenant_id is null or p_domain_id is null then
    raise exception 'invalid parameters';
  end if;

  -- Verify the domain belongs to the tenant and is eligible to be primary
  if not exists (
    select 1
    from public.tenant_domains
    where id = p_domain_id
      and tenant_id = p_tenant_id
      and removed_at is null
      and ownership_status = 'verified'
      and connection_status = 'connected'
      and dns_status = 'valid'
      and ssl_status = 'ready'
  ) then
    raise exception 'domain not eligible for primary';
  end if;

  -- Atomic update: unset current primary, set new primary
  update public.tenant_domains
  set is_primary = case when id = p_domain_id then true else false end,
      updated_at = now()
  where tenant_id = p_tenant_id
    and removed_at is null;
end;
$$;

revoke all on function public.set_primary_domain(uuid,uuid) from public;
revoke all on function public.set_primary_domain(uuid,uuid) from anon;
revoke all on function public.set_primary_domain(uuid,uuid) from authenticated;
grant execute on function public.set_primary_domain(uuid,uuid) to service_role;