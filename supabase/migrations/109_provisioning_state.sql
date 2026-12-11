-- 109_provisioning_state.sql
-- Provisioning claim and state machine for Render custom domain provisioning.
-- NOT applied to Production by this task. Apply manually via Supabase Dashboard.

-- Add provisioning state columns to tenant_domains
alter table public.tenant_domains
  add column if not exists provisioning_status text not null default 'not_started'
    check (provisioning_status in ('not_started','in_progress','provisioned','retryable_failure','unknown_outcome','reconciliation_required')),
  add column if not exists provisioning_claim_id uuid,
  add column if not exists provisioning_fence_token bigint not null default 0,
  add column if not exists provisioning_claim_expires_at timestamptz,
  add column if not exists provisioning_started_at timestamptz,
  add column if not exists provisioning_completed_at timestamptz,
  add column if not exists provisioning_error text,
  add column if not exists provisioning_retry_count int not null default 0;

-- Index for finding expired claims
create index if not exists tenant_domains_provisioning_claim_expires_idx
  on public.tenant_domains (provisioning_claim_expires_at)
  where provisioning_status = 'in_progress';

-- Index for reconciliation queries
create index if not exists tenant_domains_provisioning_status_idx
  on public.tenant_domains (provisioning_status)
  where provisioning_status in ('unknown_outcome', 'reconciliation_required', 'in_progress');

-- Comment on new columns
comment on column public.tenant_domains.provisioning_status is 'Provisioning state machine: not_started, in_progress, provisioned, retryable_failure, unknown_outcome, reconciliation_required';
comment on column public.tenant_domains.provisioning_claim_id is 'Unique claim ID for active provisioning attempt';
comment on column public.tenant_domains.provisioning_fence_token is 'Monotonically increasing token to prevent stale overwrites';
comment on column public.tenant_domains.provisioning_claim_expires_at is 'Expiration time for the current provisioning claim';
comment on column public.tenant_domains.provisioning_started_at is 'When provisioning was started';
comment on column public.tenant_domains.provisioning_completed_at is 'When provisioning reached terminal state';
comment on column public.tenant_domains.provisioning_error is 'Last error message from provisioning attempt';
comment on column public.tenant_domains.provisioning_retry_count is 'Number of provisioning attempts';