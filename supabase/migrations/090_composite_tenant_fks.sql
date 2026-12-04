-- Migration 090: Composite tenant_id foreign keys for order_items, products, categories, orders
-- Purpose: Prevent cross-tenant references by adding composite FKs that include tenant_id
-- PostgreSQL: 17.6 (supports ON DELETE SET NULL (column_name) for composite FKs since PG 15)
-- Requires: products(tenant_id, id) unique index exists (migration 016: products_tenant_id_id_unique)
--           categories(tenant_id, id) and orders(tenant_id, id) unique indexes created here
-- Preflight: Aborts if cross-tenant data mismatches exist
-- Transaction: This migration MUST run in a single explicit transaction.
--              Wrap in BEGIN/COMMIT when executing in Supabase SQL Editor.
-- Locking:
--   - ALTER TABLE ... ADD CONSTRAINT ... UNIQUE requires ACCESS EXCLUSIVE lock on the table.
--     This blocks ALL operations (SELECT, INSERT, UPDATE, DELETE, other DDL).
--     The lock is held until transaction COMMIT.
--   - ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY requires SHARE ROW EXCLUSIVE lock
--     on BOTH the referencing table AND the referenced table.
--     This blocks writes and concurrent DDL on both tables.
--     The lock is held until transaction COMMIT.
--   - The ACCESS EXCLUSIVE lock on 'orders' from the unique constraint (step 1)
--     remains held for the entire transaction, including while subsequent FK
--     constraints are added and validated in steps 2-3.
--   - SET LOCAL lock_timeout = '30s' causes any lock acquisition to fail after 30s
--     rather than blocking indefinitely.

BEGIN;
SET LOCAL lock_timeout = '30s';

-- ============================================================================
-- PREFLIGHT VALIDATION
-- ============================================================================
DO $$
DECLARE
  v_mismatch_count int;
BEGIN
  -- Check order_items -> products
  SELECT count(*) INTO v_mismatch_count
  FROM public.order_items oi
  JOIN public.products p ON oi.product_id = p.id
  WHERE oi.tenant_id != p.tenant_id;

  IF v_mismatch_count > 0 THEN
    RAISE EXCEPTION 'Preflight failed: % cross-tenant order_items->products mismatches found', v_mismatch_count;
  END IF;

  -- Check products -> categories
  SELECT count(*) INTO v_mismatch_count
  FROM public.products p
  JOIN public.categories c ON p.category_id = c.id
  WHERE p.tenant_id != c.tenant_id;

  IF v_mismatch_count > 0 THEN
    RAISE EXCEPTION 'Preflight failed: % cross-tenant products->categories mismatches found', v_mismatch_count;
  END IF;

  -- Check order_items -> orders
  SELECT count(*) INTO v_mismatch_count
  FROM public.order_items oi
  JOIN public.orders o ON oi.order_id = o.id
  WHERE oi.tenant_id != o.tenant_id;

  IF v_mismatch_count > 0 THEN
    RAISE EXCEPTION 'Preflight failed: % cross-tenant order_items->orders mismatches found', v_mismatch_count;
  END IF;
END $$;

-- ============================================================================
-- 1. ADD UNIQUE INDEXES FOR COMPOSITE FK TARGETS
-- ============================================================================
-- categories(tenant_id, id)
-- Takes ACCESS EXCLUSIVE on categories. Lock held until COMMIT.
ALTER TABLE public.categories
  ADD CONSTRAINT categories_tenant_id_id_unique UNIQUE (tenant_id, id);

-- orders(tenant_id, id)
-- Takes ACCESS EXCLUSIVE on orders. Lock held until COMMIT.
-- This blocks ALL reads and writes to orders for the remainder of the transaction.
ALTER TABLE public.orders
  ADD CONSTRAINT orders_tenant_id_id_unique UNIQUE (tenant_id, id);

-- products(tenant_id, id) already exists as products_tenant_id_id_unique (migration 016)
-- No action needed.

-- ============================================================================
-- 2. DROP EXISTING SINGLE-COLUMN FOREIGN KEYS
-- ============================================================================
-- Verified Production constraint names:
-- order_items_order_id_fkey
-- order_items_product_id_fkey
-- products_category_id_fkey
ALTER TABLE public.order_items DROP CONSTRAINT order_items_order_id_fkey;
ALTER TABLE public.order_items DROP CONSTRAINT order_items_product_id_fkey;
ALTER TABLE public.products DROP CONSTRAINT products_category_id_fkey;

-- ============================================================================
-- 3. ADD COMPOSITE FOREIGN KEYS (NATIVE PG 15+ SYNTAX)
-- ============================================================================
-- 3a. order_items -> orders (ON DELETE CASCADE)
-- Takes SHARE ROW EXCLUSIVE on BOTH the referencing table (order_items) and referenced table (orders).
-- Both locks held until COMMIT.
ALTER TABLE public.order_items
  ADD CONSTRAINT order_items_tenant_order_fkey
  FOREIGN KEY (tenant_id, order_id)
  REFERENCES public.orders (tenant_id, id)
  ON DELETE CASCADE;

-- 3b. order_items -> products (ON DELETE SET NULL on product_id ONLY)
-- Native PostgreSQL 15+ column-specific SET NULL
-- Takes SHARE ROW EXCLUSIVE on BOTH the referencing table (order_items) and referenced table (products).
-- Both locks held until COMMIT.
ALTER TABLE public.order_items
  ADD CONSTRAINT order_items_tenant_product_fkey
  FOREIGN KEY (tenant_id, product_id)
  REFERENCES public.products (tenant_id, id)
  ON DELETE SET NULL (product_id);

-- 3c. products -> categories (ON DELETE SET NULL on category_id ONLY)
-- Takes SHARE ROW EXCLUSIVE on BOTH the referencing table (products) and referenced table (categories).
-- Both locks held until COMMIT.
ALTER TABLE public.products
  ADD CONSTRAINT products_tenant_category_fkey
  FOREIGN KEY (tenant_id, category_id)
  REFERENCES public.categories (tenant_id, id)
  ON DELETE SET NULL (category_id);

-- ============================================================================
-- 4. EXISTING INDEXES PRESERVED (NO CHANGES)
-- ============================================================================
-- idx_order_items_order_id, idx_order_items_product_id, idx_products_tenant_category remain
-- New composite FKs use the unique indexes from step 1 and products_tenant_id_id_unique

COMMIT;

-- ============================================================================
-- ROLLBACK PLAN (for documentation only - not executed as part of migration)
-- ============================================================================
-- To rollback this migration, execute the following in order:
--
-- -- 1. Drop composite FKs
-- ALTER TABLE public.order_items DROP CONSTRAINT order_items_tenant_order_fkey;
-- ALTER TABLE public.order_items DROP CONSTRAINT order_items_tenant_product_fkey;
-- ALTER TABLE public.products DROP CONSTRAINT products_tenant_category_fkey;
--
-- -- 2. Recreate original single-column FKs
-- ALTER TABLE public.order_items
--   ADD CONSTRAINT order_items_order_id_fkey
--   FOREIGN KEY (order_id) REFERENCES public.orders (id) ON DELETE CASCADE;
--
-- ALTER TABLE public.order_items
--   ADD CONSTRAINT order_items_product_id_fkey
--   FOREIGN KEY (product_id) REFERENCES public.products (id) ON DELETE SET NULL;
--
-- ALTER TABLE public.products
--   ADD CONSTRAINT products_category_id_fkey
--   FOREIGN KEY (category_id) REFERENCES public.categories (id) ON DELETE SET NULL;
--
-- -- 3. Drop unique indexes created by this migration
-- ALTER TABLE public.categories DROP CONSTRAINT categories_tenant_id_id_unique;
-- ALTER TABLE public.orders DROP CONSTRAINT orders_tenant_id_id_unique;
--
-- Note: products_tenant_id_id_unique (migration 016) is NOT dropped.