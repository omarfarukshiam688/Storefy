-- Migration 111: Distributed reconciliation lock for custom domain provisioning
--
-- Creates a dedicated domain_reconciliation_runs table and two RPCs for
-- distributed mutual exclusion across serverless instances.
-- Source only; NOT executed against live database by this task.

-- =============================================================================
-- Table: domain_reconciliation_runs
-- =============================================================================

create table if not exists public.domain_reconciliation_runs (
  id uuid primary key default gen_random_uuid(),
  trigger_source text not null check (trigger_source in ('scheduled', 'manual', 'api')),
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed', 'partial', 'aborted')),
  scheduled_for date,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  lock_token text,
  lock_acquired_at timestamptz,
  lease_expires_at timestamptz,
  processed_count integer default 0,
  succeeded_count integer default 0,
  failed_count integer default 0,
  error_code text,
  error_message text,
  details jsonb default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Index for active lock lookup
create index if not exists domain_reconciliation_runs_active_lock_idx
  on public.domain_reconciliation_runs (lock_token)
  where lock_token is not null and status = 'running';

-- Index for lease expiry recovery scan
create index if not exists domain_reconciliation_runs_lease_expiry_idx
  on public.domain_reconciliation_runs (lease_expires_at)
  where lock_token is not null and status = 'running';

-- Enable RLS; no direct access for any role
alter table public.domain_reconciliation_runs enable row level security;

-- Revoke all table-level access from non-service roles
revoke all on table public.domain_reconciliation_runs from public;
revoke all on table public.domain_reconciliation_runs from anon;
revoke all on table public.domain_reconciliation_runs from authenticated;
grant all on table public.domain_reconciliation_runs to service_role;

-- =============================================================================
-- RPC: start_domain_reconciliation_run
-- =============================================================================

create or replace function public.start_domain_reconciliation_run(
  p_trigger_source text,
  p_scheduled_for date default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_run_id uuid;
  v_existing_run_id uuid;
  v_lock_token text;
  v_lease_expires_at timestamptz;
begin
  -- Validate trigger source
  if p_trigger_source not in ('scheduled', 'manual', 'api') then
    return jsonb_build_object('success', false, 'error_code', 'INVALID_TRIGGER');
  end if;

  -- Transaction-scoped advisory lock serializes concurrent start calls.
  -- Prevents two calls from both passing the lock check and inserting separate rows.
  perform pg_advisory_xact_lock(860060002);

  -- Scheduled-run idempotency: same date, running/succeeded/partial
  if p_scheduled_for is not null then
    select id into v_existing_run_id
    from public.domain_reconciliation_runs
    where scheduled_for = p_scheduled_for
      and (
        status in ('succeeded', 'partial')
        or (
          status = 'running'
          and lock_token is not null
          and lease_expires_at > now()
        )
      )
    limit 1;
    if found then
      return jsonb_build_object(
        'success', true,
        'idempotent', true,
        'run_id', v_existing_run_id,
        'status', 'already_exists'
      );
    end if;
  end if;

  -- Check for an existing non-expired lock (any trigger source)
  select id into v_existing_run_id
  from public.domain_reconciliation_runs
  where lock_token is not null
    and status = 'running'
    and lease_expires_at > now()
  limit 1
  for update;

  if found then
    return jsonb_build_object(
      'success', false,
      'error_code', 'ALREADY_RUNNING',
      'error', 'Another domain reconciliation run is in progress',
      'run_id', v_existing_run_id
    );
  end if;

  -- Recover stale/expired locks: clear lock on runs where lease expired
  update public.domain_reconciliation_runs
  set lock_token = null,
      lock_acquired_at = null,
      lease_expires_at = null,
      updated_at = now()
  where lock_token is not null
    and status = 'running'
    and lease_expires_at <= now();

  -- Generate lock token and lease (10 minutes)
  v_lock_token := gen_random_uuid()::text;
  v_lease_expires_at := now() + interval '10 minutes';

  -- Insert the run with lock held
  insert into public.domain_reconciliation_runs (
    trigger_source,
    status,
    scheduled_for,
    started_at,
    lock_token,
    lock_acquired_at,
    lease_expires_at
  ) values (
    p_trigger_source,
    'running',
    p_scheduled_for,
    now(),
    v_lock_token,
    now(),
    v_lease_expires_at
  )
  returning id into v_run_id;

  return jsonb_build_object(
    'success', true,
    'idempotent', false,
    'run_id', v_run_id,
    'status', 'running',
    'lock_token', v_lock_token,
    'lease_expires_at', v_lease_expires_at
  );
end;
$$;

-- Reassert explicit privilege restrictions on the function
revoke all on function public.start_domain_reconciliation_run(text, date) from public;
revoke all on function public.start_domain_reconciliation_run(text, date) from anon;
revoke all on function public.start_domain_reconciliation_run(text, date) from authenticated;
grant execute on function public.start_domain_reconciliation_run(text, date) to service_role;

-- =============================================================================
-- RPC: complete_domain_reconciliation_run
-- =============================================================================

create or replace function public.complete_domain_reconciliation_run(
  p_run_id uuid,
  p_status text,
  p_processed_count integer default 0,
  p_succeeded_count integer default 0,
  p_failed_count integer default 0,
  p_error_code text default null,
  p_error_message text default null,
  p_details jsonb default '{}'::jsonb,
  p_lock_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  -- Reject NULL lock tokens immediately
  if p_lock_token is null then
    return jsonb_build_object(
      'success', false,
      'error_code', 'LOCK_TOKEN_REQUIRED',
      'error', 'Lock token is required to complete a reconciliation run'
    );
  end if;

  if p_status not in ('succeeded', 'failed', 'partial', 'aborted') then
    return jsonb_build_object('success', false, 'error_code', 'INVALID_STATUS');
  end if;

  -- Verify lock ownership AND lease validity before allowing completion.
  -- A stale worker cannot complete or release a newer owner's run because
  -- this UPDATE matches both run_id AND lock_token. The lease validity
  -- check (lease_expires_at > now()) ensures that even if a stale worker
  -- holds the same token, it cannot complete after its lease has expired.
  update public.domain_reconciliation_runs
  set status = p_status,
      completed_at = now(),
      processed_count = coalesce(p_processed_count, 0),
      succeeded_count = coalesce(p_succeeded_count, 0),
      failed_count = coalesce(p_failed_count, 0),
      error_code = p_error_code,
      error_message = p_error_message,
      details = coalesce(details, '{}'::jsonb) || coalesce(p_details, '{}'::jsonb),
      lock_token = null,
      lock_acquired_at = null,
      lease_expires_at = null,
      updated_at = now()
  where id = p_run_id
    and lock_token = p_lock_token
    and lease_expires_at > now();

  if not found then
    return jsonb_build_object(
      'success', false,
      'error_code', 'LOCK_OWNERSHIP_MISMATCH',
      'error', 'Run not found, lock token does not match owner, or lease has expired'
    );
  end if;

  return jsonb_build_object('success', true, 'run_id', p_run_id, 'status', p_status);
end;
$$;

-- =============================================================================
-- RPC: renew_domain_reconciliation_lease
-- =============================================================================

create or replace function public.renew_domain_reconciliation_lease(
  p_run_id uuid,
  p_lock_token text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_new_lease_expires_at timestamptz;
begin
  -- Reject NULL lock tokens immediately
  if p_lock_token is null then
    return jsonb_build_object(
      'success', false,
      'error_code', 'LOCK_TOKEN_REQUIRED',
      'error', 'Lock token is required to renew lease'
    );
  end if;

  -- Verify ownership AND lease validity, then extend lease.
  -- A stale worker cannot renew if:
  --   - run_id doesn't match
  --   - lock_token doesn't match (ownership changed)
  --   - lease_expires_at <= now() (lease already expired)
  update public.domain_reconciliation_runs
  set lease_expires_at = now() + interval '10 minutes',
      updated_at = now()
  where id = p_run_id
    and lock_token = p_lock_token
    and status = 'running'
    and lease_expires_at > now()
  returning lease_expires_at into v_new_lease_expires_at;

  if not found then
    return jsonb_build_object(
      'success', false,
      'error_code', 'LOCK_OWNERSHIP_MISMATCH_OR_LEASE_EXPIRED',
      'error', 'Run not found, lock token does not match owner, or lease has expired'
    );
  end if;

  return jsonb_build_object(
    'success', true,
    'run_id', p_run_id,
    'lease_expires_at', v_new_lease_expires_at
  );
end;
$$;

-- Reassert explicit privilege restrictions on the function
revoke all on function public.renew_domain_reconciliation_lease(uuid, text) from public;
revoke all on function public.renew_domain_reconciliation_lease(uuid, text) from anon;
revoke all on function public.renew_domain_reconciliation_lease(uuid, text) from authenticated;
grant execute on function public.renew_domain_reconciliation_lease(uuid, text) to service_role;

-- =============================================================================
-- Reassert explicit privilege restrictions on the function
revoke all on function public.complete_domain_reconciliation_run(
  uuid,
  text,
  integer,
  integer,
  integer,
  text,
  text,
  jsonb,
  text
) from public;

revoke all on function public.complete_domain_reconciliation_run(
  uuid,
  text,
  integer,
  integer,
  integer,
  text,
  text,
  jsonb,
  text
) from anon;

revoke all on function public.complete_domain_reconciliation_run(
  uuid,
  text,
  integer,
  integer,
  integer,
  text,
  text,
  jsonb,
  text
) from authenticated;

grant execute on function public.complete_domain_reconciliation_run(
  uuid,
  text,
  integer,
  integer,
  integer,
  text,
  text,
  jsonb,
  text
) to service_role;

-- =============================================================================
-- Lease behavior documentation (read-only comments)
-- =============================================================================

-- Lease duration: 10 minutes. This is deliberately longer than the maximum
-- expected execution duration (batching 50 domains with per-domain timeouts).
--
-- Lease expiry recovery:
--   - If a worker process terminates before completing, its lease_expires_at
--     will eventually pass `now()`. The next call to
--     start_domain_reconciliation_run() clears expired locks
--     (lease_expires_at <= now()) before inserting a new run, allowing a new
--     worker to acquire the lock.
--   - The advisory lock (pg_advisory_xact_lock) is transaction-scoped and is
--     released automatically when the start RPC transaction ends (commit or
--     rollback). It serializes only the acquisition/check/insert sequence,
--     not the actual reconciliation work.
--
-- Stale worker protection:
--   - complete_domain_reconciliation_run() matches both id AND lock_token AND
--     lease_expires_at > now(). A stale worker whose lease has expired cannot
--     complete or release a newer owner's run.
--   - A stale worker with a valid (non-expired) lease could theoretically
--     complete its own run, but this is acceptable because the lease duration
--     is bounded and the reconciliation work itself is idempotent (status
--     guards in service.ts prevent unsafe overwrites).

-- End of migration 111 (source only, not applied)
