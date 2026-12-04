-- Migration 097: Update create_tenant_for_user to default currency to BDT
--
-- The create_tenant_for_user function (created in migration 011, updated in 091)
-- originally defaulted tenant currency to 'USD'. Storefy is now exclusively
-- a Bangladesh-focused platform where all tenants operate in BDT.
--
-- This migration updates the function definition so newly created tenants
-- receive BDT as their default currency. This is a forward-only change that
-- preserves all existing authorization checks, tenant isolation, STARTER plan
-- enforcement, super-admin behavior, SECURITY DEFINER settings, and grants.

BEGIN;

create or replace function public.create_tenant_for_user(
  p_name text,
  p_slug text,
  p_plan_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := auth.uid();
  v_tenant_id uuid;
  v_plan_name text;
begin
  -- Reject unauthenticated callers
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;

  -- Resolve plan name from plan_id (used only for super admin validation)
  select name into v_plan_name
  from public.plans
  where id = p_plan_id;

  -- Ordinary users always get the STARTER plan. Client-supplied plan_id is
  -- ignored for non-super-admin callers to prevent privilege escalation.
  if not public.is_super_admin() then
    select id into p_plan_id
    from public.plans
    where name = 'STARTER'
    limit 1;
  else
    -- Super admins may assign any valid plan; reject invalid plan IDs.
    if v_plan_name is null then
      raise exception 'Invalid plan ID';
    end if;
  end if;

  -- Enforce one active tenant per user
  if exists (
    select 1
    from public.tenant_members tm
    join public.tenants t on t.id = tm.tenant_id
    where tm.user_id = v_user_id
      and tm.is_active
      and t.is_active
  ) then
    raise exception 'User already has an active tenant';
  end if;

  -- Insert the tenant with BDT as default currency
  insert into public.tenants (name, slug, plan_id, settings)
  values (
    p_name,
    p_slug,
    p_plan_id,
    jsonb_build_object(
      'display_name', p_name,
      'description', '',
      'contact_email', null,
      'contact_phone', null,
      'address', null,
      'currency', 'BDT',
      'timezone', 'UTC',
      'logo_url', null,
      'favicon_url', null
    )
  )
  returning id into v_tenant_id;

  -- Insert the tenant membership
  insert into public.tenant_members (tenant_id, user_id, role)
  values (v_tenant_id, v_user_id, 'tenant_admin');

  -- Set the user's default tenant
  update public.profiles
  set default_tenant_id = v_tenant_id
  where id = v_user_id;

  return v_tenant_id;
end;
$$;

revoke execute on function public.create_tenant_for_user(text, text, uuid) from public;
grant execute on function public.create_tenant_for_user(text, text, uuid) to authenticated, service_role;

COMMIT;