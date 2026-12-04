-- Migration 099: Update products table currency default to BDT
--
-- The products table (created in migration 013) defaulted currency to 'USD'.
-- Storefy is now exclusively a Bangladesh-focused platform where all products
-- are priced in BDT (Bangladeshi Taka).
--
-- This migration changes the default currency for new products to BDT.
-- Existing product currency values are NOT modified - only the default for
-- new inserts is changed.

BEGIN;

alter table public.products
alter column currency set default 'BDT';

COMMIT;