-- Migration 096: Fix tenant currency default for existing tenants
-- 
-- Background:
-- Migration 091 (create_tenant_for_user) originally defaulted currency to 'USD'.
-- Migration 091 was later edited to default to 'BDT', but the function was already
-- applied to existing databases. New tenants on those databases still receive 'USD'.
-- 
-- This migration updates ONLY tenants that never had currency explicitly configured.
-- It preserves explicitly set currencies (including intentional USD choices).
--
-- Affected: tenants where settings is null, empty object, or missing currency key.
-- Unaffected: tenants where settings->>'currency' is explicitly set to any value.

BEGIN;

-- ============================================================================
-- Read-only analysis query (run first to preview affected tenants)
-- ============================================================================
-- SELECT 
--   id,
--   name,
--   slug,
--   settings,
--   settings->>'currency' as current_currency,
--   CASE 
--     WHEN settings IS NULL THEN 'settings is null'
--     WHEN settings = '{}'::jsonb THEN 'settings is empty object'
--     WHEN settings->>'currency' IS NULL THEN 'currency key missing'
--     ELSE 'explicitly set'
--   END as currency_status
-- FROM public.tenants
-- WHERE settings IS NULL 
--    OR settings = '{}'::jsonb 
--    OR settings->>'currency' IS NULL
-- ORDER BY created_at;

-- ============================================================================
-- Safe update: only tenants with missing/unset currency
-- ============================================================================
UPDATE public.tenants
SET settings = jsonb_set(
  COALESCE(settings, '{}'::jsonb),
  '{currency}',
  '"BDT"'::jsonb
)
WHERE settings IS NULL 
   OR settings = '{}'::jsonb 
   OR settings->>'currency' IS NULL;

-- ============================================================================
-- Verify the update
-- ============================================================================
-- SELECT 
--   id,
--   name,
--   slug,
--   settings->>'currency' as currency_after
-- FROM public.tenants
-- WHERE settings->>'currency' = 'BDT'
-- ORDER BY updated_at DESC
-- LIMIT 20;

COMMIT;