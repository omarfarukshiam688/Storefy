BEGIN;

-- create_tenant_for_user:
-- Only authenticated users and service_role should execute this function.
REVOKE EXECUTE
ON FUNCTION public.create_tenant_for_user(text, text, uuid)
FROM PUBLIC, anon;

GRANT EXECUTE
ON FUNCTION public.create_tenant_for_user(text, text, uuid)
TO authenticated, service_role;


-- publish_tenant_storefront_config:
-- Only authenticated users should execute this function.
REVOKE EXECUTE
ON FUNCTION public.publish_tenant_storefront_config(uuid)
FROM PUBLIC, anon, service_role;

GRANT EXECUTE
ON FUNCTION public.publish_tenant_storefront_config(uuid)
TO authenticated;

COMMIT;
