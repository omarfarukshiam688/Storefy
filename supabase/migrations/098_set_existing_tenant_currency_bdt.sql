-- Migration 098: Set all existing tenant currencies to BDT
--
-- Storefy is exclusively a Bangladesh-focused platform where all tenants
-- operate in BDT (Bangladeshi Taka). This migration updates all existing
-- tenant records to use BDT as their currency, regardless of previous values.
--
-- Since Storefy never officially supported multi-currency, any non-BDT
-- currency values were legacy defaults, not intentional merchant choices.
-- This migration standardizes all tenants to BDT.

BEGIN;

-- Update all tenants to use BDT currency
update public.tenants
set settings = jsonb_set(
  coalesce(settings, '{}'::jsonb),
  '{currency}',
  '"BDT"'::jsonb
);

-- Verify the update
-- select id, name, slug, settings->>'currency' as currency from public.tenants;

COMMIT;