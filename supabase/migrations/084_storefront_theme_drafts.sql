BEGIN;

-- 1. Table: CREATE IF NOT EXISTS (PostgreSQL 10+)
CREATE TABLE IF NOT EXISTS public.tenant_storefront_configs (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants (id) ON DELETE CASCADE,
  draft_config jsonb NOT NULL CHECK (jsonb_typeof(draft_config) = 'object'),
  draft_base_settings jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(draft_base_settings) = 'object'),
  published_config jsonb CHECK (published_config IS NULL OR jsonb_typeof(published_config) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Trigger: guard with IF NOT EXISTS
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger 
    WHERE tgname = 'set_tenant_storefront_configs_updated_at'
      AND tgrelid = 'public.tenant_storefront_configs'::regclass
  ) THEN
    CREATE TRIGGER set_tenant_storefront_configs_updated_at
      BEFORE UPDATE ON public.tenant_storefront_configs
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END $$;

-- 3. RLS + Policy: guard policy creation
ALTER TABLE public.tenant_storefront_configs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'tenant_storefront_configs' 
    AND policyname = 'Tenant admins can read their storefront drafts'
  ) THEN
    CREATE POLICY "Tenant admins can read their storefront drafts"
      ON public.tenant_storefront_configs FOR SELECT TO authenticated
      USING (public.is_tenant_admin(tenant_id));
  END IF;
END $$;

-- 4. Grants (idempotent)
GRANT SELECT ON public.tenant_storefront_configs TO authenticated;
GRANT ALL ON public.tenant_storefront_configs TO service_role;

-- 5. Publish Function: CREATE OR REPLACE is safe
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
BEGIN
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

-- 6. Function grants (idempotent)
REVOKE ALL ON FUNCTION public.publish_tenant_storefront_config(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.publish_tenant_storefront_config(uuid) TO authenticated;

-- 7. store_assets: asset_type check constraint — SAFE DROP + ADD
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conrelid = 'public.store_assets'::regclass 
    AND conname = 'store_assets_asset_type_check'
  ) THEN
    ALTER TABLE public.store_assets DROP CONSTRAINT store_assets_asset_type_check;
  END IF;
END $$;

ALTER TABLE public.store_assets
  ADD CONSTRAINT store_assets_asset_type_check
  CHECK (asset_type IN ('logo', 'hero', 'about', 'favicon', 'theme'));

-- 8. store_assets: unique index — CHECK DUPLICATES FIRST, THEN CREATE
DO $$
DECLARE
  v_dup_count int;
BEGIN
  -- Check for duplicates that would violate the new index
  SELECT count(*) INTO v_dup_count
  FROM (
    SELECT tenant_id, asset_type, count(*) 
    FROM public.store_assets 
    WHERE asset_type <> 'theme'
    GROUP BY tenant_id, asset_type
    HAVING count(*) > 1
  ) d;
  
  IF v_dup_count > 0 THEN
    RAISE EXCEPTION 'Cannot create unique index: % tenant/asset_type pairs have duplicate non-theme assets. Resolve duplicates first.', v_dup_count;
  END IF;
  
  -- Drop old constraint if exists
  IF EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conrelid = 'public.store_assets'::regclass 
    AND conname = 'store_assets_tenant_type_unique'
  ) THEN
    ALTER TABLE public.store_assets DROP CONSTRAINT store_assets_tenant_type_unique;
  END IF;
  
  -- Create new partial unique index (allows multiple 'theme' per tenant)
  CREATE UNIQUE INDEX IF NOT EXISTS store_assets_tenant_singleton_type_unique
    ON public.store_assets (tenant_id, asset_type)
    WHERE asset_type <> 'theme';
END $$;

-- 9. Comments
COMMENT ON TABLE public.tenant_storefront_configs IS
  'Tenant-owned theme draft and published storefront snapshots; draft changes are not public until the atomic publish RPC succeeds.';

COMMENT ON COLUMN public.store_assets.asset_type IS
  'The theme type permits multiple staged theme images. Before downgrading, remove or reclassify those rows and restore the prior tenant/type uniqueness constraint.';

COMMIT;