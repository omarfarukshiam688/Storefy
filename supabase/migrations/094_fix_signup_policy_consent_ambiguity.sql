BEGIN;

-- Fix 42702: ambiguous column reference "terms_version" in record_signup_policy_consent()
--
-- Root cause: PL/pgSQL local variables `privacy_version` and `terms_version` conflicted
-- with table columns `privacy_policy_version` and `terms_version` in public.user_policy_consents.
-- When the INSERT ... ON CONFLICT clause referenced `terms_version`, PostgreSQL could not
-- disambiguate whether it meant the column or the local variable, raising error 42702.
--
-- Fix: Renamed local variables to v_privacy_version and v_terms_version throughout the
-- function body. This eliminates the ambiguity while preserving all validation logic,
-- table constraints, trigger compatibility, function signature, and permissions.
--
-- Safety: CREATE OR REPLACE preserves the function name and signature (returns trigger,
-- no arguments). The existing trigger on_auth_user_policy_consent references the function
-- by name and continues to work without modification. No trigger drop/recreate is needed.
--
-- Table structure, NOT NULL constraints, CHECK constraints, UNIQUE constraint,
-- RLS policies, and permissions are all unchanged.

create or replace function public.record_signup_policy_consent()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  consent jsonb := new.raw_user_meta_data -> 'legal_consent';
  v_privacy_version text;
  v_terms_version text;
begin
  if jsonb_typeof(consent) is distinct from 'object'
    or (consent -> 'privacy_accepted') is distinct from 'true'::jsonb
    or (consent -> 'terms_accepted') is distinct from 'true'::jsonb then
    raise exception 'Sign-up requires explicit acceptance of both legal policies'
      using errcode = '23514';
  end if;

  v_privacy_version := nullif(btrim(consent ->> 'privacy_policy_version'), '');
  v_terms_version := nullif(btrim(consent ->> 'terms_version'), '');

  if v_privacy_version is null or length(v_privacy_version) > 32
    or v_terms_version is null or length(v_terms_version) > 32 then
    raise exception 'Sign-up requires valid legal policy versions'
      using errcode = '23514';
  end if;

  insert into public.user_policy_consents (
    user_id,
    privacy_policy_version,
    terms_version,
    privacy_policy_accepted,
    terms_accepted
  )
  values (
    new.id,
    v_privacy_version,
    v_terms_version,
    true,
    true
  )
  on conflict (user_id, privacy_policy_version, terms_version) do nothing;

  return new;
end;
$$;

-- Preserve existing permissions (no changes from migration 083)
revoke all on function public.record_signup_policy_consent()
  from public, anon, authenticated, service_role;

COMMIT;
