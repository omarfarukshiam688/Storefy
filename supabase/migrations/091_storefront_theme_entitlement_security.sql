-- Migration 091: Storefront theme entitlement security hardening
--
-- Fix 1: Tenant creation plan privilege escalation
--   - create_tenant_for_user now enforces STARTER plan for ordinary users
--   - Non-STARTER plan IDs require super admin authorization
--   - Invalid plan IDs default to STARTER
--
-- Fix 2: Publish RPC defense-in-depth
--   - publish_tenant_storefront_config now validates theme entitlement
--   - STARTER: hearth-table, mode-atelier only
--   - GROWTH/BUSINESS: all 8 themes
--   - Internal tenants (is_internal === true): all 8 themes
--
-- Safety: CREATE OR REPLACE preserves function signature and permissions.
-- No data is modified. No existing records are changed.

BEGIN;

-- ============================================================================
-- Fix 1: Enforce STARTER plan for ordinary users during tenant creation
-- ============================================================================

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

  -- Insert the tenant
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

-- ============================================================================
-- Fix 2: Add theme entitlement validation to publish_tenant_storefront_config
-- ============================================================================

create or replace function public.publish_tenant_storefront_config(p_tenant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_draft jsonb;
  v_base_settings jsonb;
  v_settings jsonb;
  v_published jsonb;
  v_value text;
  v_theme_id text;
  v_plan_name text;
  v_is_internal boolean;
begin
  IF NOT public.is_tenant_admin(p_tenant_id) THEN
    RAISE EXCEPTION 'Tenant admin access required' USING errcode = '42501';
  END IF;

  SELECT draft_config, draft_base_settings
  INTO v_draft, v_base_settings
  FROM public.tenant_storefront_configs
  WHERE tenant_id = p_tenant_id
  FOR UPDATE;

  IF v_draft IS NULL THEN
    RAISE EXCEPTION 'Storefront draft not found' USING errcode = 'P0002';
  END IF;

  SELECT COALESCE(settings, '{}'::jsonb)
  INTO v_settings
  FROM public.tenants
  WHERE id = p_tenant_id
  FOR UPDATE;

  -- Extract theme_id from the draft configuration
  v_theme_id := v_draft ->> 'theme_id';

  -- Resolve the tenant's active plan name from subscription
  select p.name into v_plan_name
  from public.subscriptions s
  join public.plans p on p.id = s.plan_id
  where s.tenant_id = p_tenant_id
    and s.status in ('active', 'trialing', 'past_due', 'suspended', 'canceled', 'expired')
  order by s.current_period_end desc
  limit 1;

  -- Fallback to tenant's plan_id
  if v_plan_name is null then
    select p.name into v_plan_name
    from public.tenants t
    join public.plans p on p.id = t.plan_id
    where t.id = p_tenant_id;
  end if;

  -- Internal tenant entitlement: exact JSON boolean true from trusted settings.
  -- Use -> (returns jsonb) compared against 'true'::jsonb so that a JSON string
  -- "true" does NOT grant access — only the actual JSON boolean true does.
  v_is_internal := (v_settings -> 'is_internal') = 'true'::jsonb;

-- Validate theme ID against the official theme catalog before plan entitlement check.
-- Reject NULL, empty, malformed, or unknown theme IDs for ALL plans,
-- including GROWTH, BUSINESS, and Internal tenants.
if v_theme_id is null or v_theme_id = '' then
    raise exception 'Storefront draft has no theme_id' using errcode = '42501';
end if;

if v_theme_id not in (
    'sugar-studio',
    'hearth-table',
    'mode-atelier',
    'glow-house',
    'circuit-lab',
    'form-and-field',
    'paper-trail',
    'motion-club'
) then
    raise exception 'Unknown or unsupported storefront theme: %', v_theme_id using errcode = '42501';
end if;

-- Validate theme entitlement before publishing.
-- Fail closed: only internal tenants, STARTER with approved themes, or
-- GROWTH/BUSINESS plans may publish. NULL/unknown plans are rejected.
if v_is_internal then
    -- Internal tenants receive all 8 themes; theme ID already validated above.
    null;
elsif upper(v_plan_name) = 'GROWTH' then
    -- GROWTH: all 8 themes; theme ID already validated above.
    null;
elsif upper(v_plan_name) = 'BUSINESS' then
    -- BUSINESS: all 8 themes; theme ID already validated above.
    null;
elsif upper(v_plan_name) = 'STARTER' then
    -- STARTER: only hearth-table and mode-atelier are approved.
    if v_theme_id not in ('hearth-table', 'mode-atelier') then
      raise exception 'Theme % is not approved for STARTER plan', v_theme_id
        using errcode = '42501';
    end if;
  else
    -- NULL, unknown, or unrecognized plan: reject publishing (fail closed).
    raise exception 'No active plan found for tenant %', p_tenant_id
      using errcode = '42501';
  end if;

  v_published := v_draft;

  -- primary_color sync
  IF COALESCE(v_draft #>> '{branding,primary_color}', '') = COALESCE(v_base_settings ->> 'primary_color', '') THEN
    v_value := v_settings ->> 'primary_color';
    IF v_value ~ '^#[0-9A-Fa-f]{6}$' THEN
      v_published := jsonb_set(v_published, '{branding,primary_color}', to_jsonb(v_value), true);
    END IF;
  END IF;

  -- logo_path sync
  IF COALESCE(v_draft #>> '{branding,logo_path}', '') = COALESCE(v_base_settings ->> 'logo_url', '') THEN
    v_value := v_settings ->> 'logo_url';
    IF v_value IS NULL OR v_value ~ '^https?://' OR v_value LIKE 'tenant/' || p_tenant_id::text || '/branding/%' THEN
      v_published := jsonb_set(v_published, '{branding,logo_path}', COALESCE(v_settings -> 'logo_url', 'null'::jsonb), true);
    END IF;
  END IF;

  -- favicon_path sync
  IF COALESCE(v_draft #>> '{branding,favicon_path}', '') = COALESCE(v_base_settings ->> 'favicon_url', '') THEN
    v_value := v_settings ->> 'favicon_url';
    IF v_value IS NULL OR v_value ~ '^https?://' OR v_value LIKE 'tenant/' || p_tenant_id::text || '/branding/%' THEN
      v_published := jsonb_set(v_published, '{branding,favicon_path}', COALESCE(v_settings -> 'favicon_url', 'null'::jsonb), true);
    END IF;
  END IF;

  -- contact email sync
  IF COALESCE(v_draft #>> '{contact,email}', '') = COALESCE(v_base_settings ->> 'contact_email', '') THEN
    v_value := v_settings ->> 'contact_email';
    IF v_value IS NULL OR v_value = '' OR POSITION('@' IN v_value) > 1 THEN
      v_published := jsonb_set(v_published, '{contact,email}', to_jsonb(COALESCE(v_value, '')), true);
    END IF;
  END IF;

  -- contact phone sync
  IF COALESCE(v_draft #>> '{contact,phone}', '') = COALESCE(v_base_settings ->> 'contact_phone', '') THEN
    v_published := jsonb_set(v_published, '{contact,phone}', to_jsonb(COALESCE(v_settings ->> 'contact_phone', '')), true);
  END IF;

  -- contact address sync
  IF COALESCE(v_draft #>> '{contact,address}', '') = COALESCE(v_base_settings ->> 'contact_address', '') THEN
    v_published := jsonb_set(v_published, '{contact,address}', to_jsonb(COALESCE(v_settings ->> 'contact_address', '')), true);
  END IF;

  v_settings := COALESCE(v_settings, '{}'::jsonb) || jsonb_build_object(
    'primary_color', v_published #>> '{branding,primary_color}',
    'logo_url', v_published #> '{branding,logo_path}',
    'favicon_url', v_published #> '{branding,favicon_path}',
    'contact_email', NULLIF(v_published #>> '{contact,email}', ''),
    'contact_phone', NULLIF(v_published #>> '{contact,phone}', ''),
    'address', NULLIF(v_published #>> '{contact,address}', '')
  );

  UPDATE public.tenant_storefront_configs
  SET draft_config = v_published,
      published_config = v_published,
      draft_base_settings = v_settings
  WHERE tenant_id = p_tenant_id
  RETURNING published_config INTO v_published;

  UPDATE public.tenants
  SET settings = v_settings
  WHERE id = p_tenant_id;

  RETURN v_published;
END;
$$;

-- Function grants (idempotent)
REVOKE ALL ON FUNCTION public.publish_tenant_storefront_config(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.publish_tenant_storefront_config(uuid) TO authenticated;

COMMIT;
