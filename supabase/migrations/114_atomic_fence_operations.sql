-- Migration 114: Atomic fence token operations for provisioning and reconciliation
--
-- Provides server-side atomic operations to prevent race conditions when
-- multiple workers attempt to acquire provisioning or reconciliation
-- ownership of the same domain concurrently.
--
-- Uses provisioning_fence_token as a SHARED fence token for both flows,
-- preventing cross-flow races where provisioning and reconciliation could
-- both claim ownership using separate tokens.
--
-- Source only; NOT executed against live database by this task.

-- =============================================================================
-- RPC: increment_provisioning_fence
-- Atomically increments provisioning_fence_token for reconciliation claims.
-- Returns the new fence token value, or NULL if the domain is not in a
-- reconcilable state.
-- =============================================================================

create or replace function public.increment_provisioning_fence(
  p_domain_id uuid,
  p_tenant_id uuid
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_new_token bigint;
begin
  update public.tenant_domains
  set provisioning_fence_token = provisioning_fence_token + 1
  where id = p_domain_id
    and tenant_id = p_tenant_id
    and provisioning_status in ('unknown_outcome', 'reconciliation_required', 'in_progress')
  returning provisioning_fence_token into v_new_token;

  return v_new_token;
end;
$$;

-- Reassert explicit privilege restrictions
revoke all on function public.increment_provisioning_fence(uuid, uuid) from public;
revoke all on function public.increment_provisioning_fence(uuid, uuid) from anon;
revoke all on function public.increment_provisioning_fence(uuid, uuid) from authenticated;
grant execute on function public.increment_provisioning_fence(uuid, uuid) to service_role;

-- =============================================================================
-- RPC: acquire_provisioning_claim
-- Atomically acquires a provisioning claim: increments fence token, sets
-- status to in_progress, and records claim metadata. Returns the new fence
-- token, or NULL if the domain is not in a claimable state.
-- =============================================================================

create or replace function public.acquire_provisioning_claim(
  p_domain_id uuid,
  p_tenant_id uuid,
  p_claim_id uuid,
  p_expires_at timestamptz,
  p_started_at timestamptz
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_new_token bigint;
begin
  update public.tenant_domains
  set provisioning_fence_token = provisioning_fence_token + 1,
      provisioning_status = 'in_progress',
      provisioning_claim_id = p_claim_id,
      provisioning_claim_expires_at = p_expires_at,
      provisioning_started_at = p_started_at,
      provisioning_error = null,
      provisioning_retry_count = provisioning_retry_count + 1
  where id = p_domain_id
    and tenant_id = p_tenant_id
    and (
      provisioning_status in ('not_started', 'retryable_failure')
      or (
        provisioning_status = 'in_progress'
        and provisioning_claim_expires_at is not null
        and provisioning_claim_expires_at < now()
      )
    )
    and (provisioning_claim_expires_at is null or provisioning_claim_expires_at < now())
  returning provisioning_fence_token into v_new_token;

  return v_new_token;
end;
$$;

-- Reassert explicit privilege restrictions
revoke all on function public.acquire_provisioning_claim(uuid, uuid, uuid, timestamptz, timestamptz) from public;
revoke all on function public.acquire_provisioning_claim(uuid, uuid, uuid, timestamptz, timestamptz) from anon;
revoke all on function public.acquire_provisioning_claim(uuid, uuid, uuid, timestamptz, timestamptz) from authenticated;
grant execute on function public.acquire_provisioning_claim(uuid, uuid, uuid, timestamptz, timestamptz) to service_role;

-- End of migration 114 (source only, not applied)
