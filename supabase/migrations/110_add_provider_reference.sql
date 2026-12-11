
-- Migration 110: Add provider_reference

ALTER TABLE public.tenant_domains
  ADD COLUMN IF NOT EXISTS provider_reference text;

COMMENT ON COLUMN public.tenant_domains.provider_reference IS
  'Provider-specific custom domain resource ID. Render: custom domain UUID. Mock: mock:<hostname>. Null before provisioning.';
