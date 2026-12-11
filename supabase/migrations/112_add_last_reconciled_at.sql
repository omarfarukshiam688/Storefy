-- Migration 112: Add last_reconciled_at to tenant_domains
--
-- Adds a reconciliation-specific timestamp to prevent starvation of
-- newer eligible domains when older records repeatedly fail
-- reconciliation (e.g., provider listing returns no match).
-- Source only; NOT executed against live database by this task.

alter table public.tenant_domains
  add column if not exists last_reconciled_at timestamptz;

-- Partial index for eligible reconciliation queries, ordered by
-- last_reconciled_at ASC NULLS FIRST so never-reconciled or
-- least-recently-reconciled domains are processed first.
create index if not exists tenant_domains_last_reconciled_at_idx
  on public.tenant_domains (last_reconciled_at ASC NULLS FIRST, updated_at ASC)
  where provisioning_status in ('unknown_outcome', 'reconciliation_required', 'in_progress');

comment on column public.tenant_domains.last_reconciled_at is
  'Last time reconciliation was attempted for this domain. Updated on every
  reconciliation attempt regardless of outcome, to prevent starvation of
  newer eligible domains when older records repeatedly fail.';

-- End of migration 112 (source only, not applied)
