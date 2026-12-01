BEGIN;

-- Add plan entitlement check to publish_tenant_storefront_config (defense in depth).
-- The API layer already validates entitlement before calling this RPC; this migration
-- enforces it inside the SECURITY DEFINER function itself so the DB is the source of truth.
CREATE OR REPLACE FUNCTION public.publish_tenant_storefront_config(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_draft jsonb;
  v_base_settings jsonb;
  v_settings jsonb;
  v_published jsonb;
  v_value text;
  v_plan_name text;
  v_theme_id text;
  v_is_internal boolean;
BEGIN
  IF NOT public.is_tenant_admin(p_tenant_id) THEN
    RAISE EXCEPTION 'Tenant admin access required' USING errcode = '42501';
  END IF;

  -- Plan entitlement check: resolve the tenant's plan and theme.
  SELECT t.is_internal, p.name
  INTO v_is_internal, v_plan_name
  FROM public.tenants t
  LEFT JOIN public.plans p ON t.plan_id = p.id
  WHERE t.id = p_tenant_id;

  SELECT draft_config ->> 'theme_id'
  INTO v_theme_id
  FROM public.tenant_storefront_configs
  WHERE tenant_id = p_tenant_id;

  -- Internal tenants bypass theme restrictions.
  IF NOT v_is_internal AND v_theme_id IS NOT NULL THEN
    IF v_plan_name = 'STARTER' AND v_theme_id NOT IN ('hearth-table', 'mode-atelier') THEN
      RAISE EXCEPTION 'Theme % is not approved for STARTER plan', v_theme_id USING errcode = '42501';
    END IF;

    -- GROWTH and BUSINESS allow all themes. Unknown/inactive plans default to STARTER restrictions.
    IF v_plan_name IS DISTINCT FROM 'STARTER'
      AND v_plan_name IS DISTINCT FROM 'GROWTH'
      AND v_plan_name IS DISTINCT FROM 'BUSINESS'
      AND v_theme_id NOT IN ('hearth-table', 'mode-atelier') THEN
      RAISE EXCEPTION 'Theme % is not approved for plan %', v_theme_id, COALESCE(v_plan_name, 'unknown') USING errcode = '42501';
    END IF;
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
  IF COALESCE(v_draft #>> '{contact,address}', '') = COALESCE(v_base_settings ->> 'address', '') THEN
    v_published := jsonb_set(v_published, '{contact,address}', to_jsonb(COALESCE(v_settings ->> 'address', '')), true);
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

-- Re-establish grants (CREATE OR REPLACE preserves existing privileges, but be explicit)
REVOKE ALL ON FUNCTION public.publish_tenant_storefront_config(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.publish_tenant_storefront_config(uuid) TO authenticated;

COMMIT;
