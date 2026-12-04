BEGIN;

-- Migration 089: Revoke authenticated EXECUTE on create_subscription_renewal_payment
-- The application does not call this RPC; it uses direct payments.insert() via service_role.
-- The authenticated grant was unnecessary and is removed to minimize the attack surface.
-- service_role grant is preserved for any future administrative use.

REVOKE EXECUTE
ON FUNCTION public.create_subscription_renewal_payment(
    uuid, uuid, numeric, numeric, text, text, timestamptz, timestamptz, jsonb
)
FROM authenticated;

-- service_role grant from migration 059 (line 157) remains intact

COMMIT;