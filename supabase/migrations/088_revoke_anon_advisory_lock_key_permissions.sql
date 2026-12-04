BEGIN;

-- Migration 088: Revoke anon and authenticated EXECUTE on tenant_advisory_lock_key
-- Corrective migration: Production analysis confirmed this function is callable by anon
-- via PostgREST RPC. The function is a pure computation (MD5 hash derivation) with
-- no side effects, but explicit revocation removes the permission exposure.
--
-- All legitimate callers are SECURITY DEFINER functions (approve_or_reject_payment,
-- apply_subscription_downgrades, create_product, etc.) that execute as their definer
-- (owner has implicit EXECUTE). No authenticated client or frontend calls this
-- function directly. service_role grant is preserved for direct administrative use.

REVOKE EXECUTE ON FUNCTION public.tenant_advisory_lock_key(uuid) FROM anon;

REVOKE EXECUTE ON FUNCTION public.tenant_advisory_lock_key(uuid) FROM authenticated;

-- service_role grant from migration 057 (line 146) remains intact

COMMIT;