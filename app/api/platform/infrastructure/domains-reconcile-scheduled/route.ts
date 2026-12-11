import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/admin';
import { reconcileProvisioning } from '@/lib/domains/service';
import type { TenantDomain } from '@/lib/domains/types';

const BATCH_SIZE = 50;

// Lease lifecycle constants
const LEASE_DURATION_MS = 10 * 60 * 1000;          // 10 minutes - matches DB lease
const LEASE_RENEWAL_BUFFER_MS = 2 * 60 * 1000;     // Renew 2 minutes before expiry
const MAX_TOTAL_EXECUTION_MS = 8 * 60 * 1000;      // 8 minutes total, safely below lease
const DOMAIN_TIMEOUT_MS = 30 * 1000;               // 30 seconds per domain

/**
 * Authenticate the scheduled job via Bearer token.
 * Returns false if the secret is not configured or the token doesn't match.
 */
function authorized(req: NextRequest): boolean {
  const expected = process.env.INFRA_RECONCILIATION_SECRET;
  if (!expected) return false;
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  return token.length > 0 && token === expected;
}

/**
 * Create a promise that rejects if the given promise doesn't resolve within ms.
 * The underlying promise is NOT cancelled (Node.js doesn't support true
 * cancellation), but we stop waiting for its result after the timeout.
 */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout>;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(`Domain reconciliation timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timeoutId));
}

/**
 * Verify the current run still owns a valid lease by attempting renewal.
 * Renewal extends the lease by LEASE_DURATION_MS. Returns false if:
 *   - The run doesn't exist
 *   - The lock token doesn't match (ownership changed to another worker)
 *   - The lease has already expired
 */
async function ensureLeaseValid(
  supabase: ReturnType<typeof createServiceClient>,
  runId: string,
  lockToken: string
): Promise<boolean> {
  const { data, error } = await supabase.rpc("renew_domain_reconciliation_lease", {
    p_run_id: runId,
    p_lock_token: lockToken,
  });

  if (error) {
    console.error("Domain reconciliation: lease renewal failed", error);
    return false;
  }

  const result = data as any;
  return result?.success === true;
}

/**
 * Fetch eligible domains for reconciliation.
 * Eligible states: unknown_outcome, reconciliation_required,
 * or in_progress with an expired claim.
 * Ordered by last_reconciled_at ASC NULLS FIRST (never-reconciled first),
 * then updated_at ASC as tiebreaker, to prevent starvation of newer records.
 */
async function fetchEligibleDomains(supabase: ReturnType<typeof createServiceClient>): Promise<TenantDomain[]> {
  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from("tenant_domains")
    .select("id, tenant_id, normalized_hostname, provisioning_status, provisioning_claim_expires_at, provisioning_claim_id, provisioning_fence_token, removed_at, ownership_status, last_reconciled_at")
    .in("provisioning_status", ["unknown_outcome", "reconciliation_required", "in_progress"])
    .order("last_reconciled_at", { ascending: true, nullsFirst: true })
    .order("updated_at", { ascending: true })
    .limit(BATCH_SIZE);

  if (error) {
    console.error("Domain reconciliation: failed to fetch eligible domains", error);
    return [];
  }

  const rows = (data ?? []) as unknown as TenantDomain[];

  // Filter: for in_progress, only include if claim has expired.
  // unknown_outcome and reconciliation_required are always eligible.
  return rows.filter((row) => {
    if (row.provisioning_status === "in_progress") {
      if (!row.provisioning_claim_expires_at) return false;
      return new Date(row.provisioning_claim_expires_at) <= new Date();
    }
    return true;
  });
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  // Acquire distributed lock via RPC.
  let runId: string | null = null;
  let lockToken: string | null = null;
  let completionError: Error | null = null;

  try {
    const supabase = createServiceClient();

    // Start the reconciliation run and acquire the lock atomically.
    const { data: startResult, error: startError } = await supabase.rpc(
      "start_domain_reconciliation_run",
      { p_trigger_source: "scheduled", p_scheduled_for: null }
    );

    if (startError) {
      console.error("Domain reconciliation: failed to acquire lock", startError);
      return NextResponse.json(
        { ok: false, error: "Failed to acquire reconciliation lock" },
        { status: 500 }
      );
    }

    if (!startResult || !(startResult as any).success) {
      const startData = startResult as any;
      if (startData.error_code === "ALREADY_RUNNING") {
        return NextResponse.json(
          { ok: false, error: "Domain reconciliation already in progress", run_id: startData.run_id },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { ok: false, error: startData.error || "Failed to acquire reconciliation lock" },
        { status: 500 }
      );
    }

    runId = (startResult as any).run_id as string;
    lockToken = (startResult as any).lock_token as string;

    const startedAt = Date.now();
    const results: Array<{ domainId: string; tenantId: string; status: string; error?: string }> = [];
    let processed = 0;
    let succeeded = 0;
    let failed = 0;

    console.log(
      `Domain reconciliation: starting run ${runId} batch of eligible domains`,
      { batchSize: BATCH_SIZE, runId, startedAt: new Date(startedAt).toISOString() }
    );

    // Fetch eligible domains after acquiring the lock.
    const eligible = await fetchEligibleDomains(supabase);

    for (const domain of eligible) {
      // Check total execution budget before starting each domain.
      // Ensures we never run longer than MAX_TOTAL_EXECUTION_MS,
      // which is safely below the LEASE_DURATION_MS.
      if (Date.now() - startedAt > MAX_TOTAL_EXECUTION_MS) {
        console.log(`Domain reconciliation: run ${runId} stopping - total execution budget exceeded`);
        break;
      }

      // Verify the current run still owns a valid lease before processing
      // this domain. If the lease has expired or ownership changed (another
      // worker took over), stop immediately to avoid stale-worker damage.
      const leaseValid = await ensureLeaseValid(supabase, runId, lockToken);
      if (!leaseValid) {
        console.log(`Domain reconciliation: run ${runId} stopping - lease no longer valid`);
        break;
      }

      try {
        // Wrap each domain reconciliation in a per-domain timeout so that
        // a hung provider request cannot block the entire run indefinitely.
        const result = await withTimeout(
          reconcileProvisioning(domain.tenant_id, domain.id),
          DOMAIN_TIMEOUT_MS
        );

        processed += 1;

        if (result.status === "provisioned") {
          succeeded += 1;
        } else {
          failed += 1;
        }

        results.push({
          domainId: domain.id,
          tenantId: domain.tenant_id,
          status: result.status,
          error: result.error,
        });

        console.log(
          `Domain reconciliation: domain ${domain.id} tenant ${domain.tenant_id} -> ${result.status}`,
          { domainId: domain.id, tenantId: domain.tenant_id, status: result.status, error: result.error }
        );
      } catch (error) {
        processed += 1;
        failed += 1;
        const msg = error instanceof Error ? error.message : "Unknown error";
        results.push({
          domainId: domain.id,
          tenantId: domain.tenant_id,
          status: "unknown_outcome",
          error: msg,
        });
        console.error(
          `Domain reconciliation: domain ${domain.id} tenant ${domain.tenant_id} failed`,
          { domainId: domain.id, tenantId: domain.tenant_id, error: msg }
        );
      }
    }

    const durationMs = Date.now() - startedAt;

    console.log(
      `Domain reconciliation: run ${runId} complete`,
      {
        runId,
        processed,
        succeeded,
        failed,
        durationMs,
      }
    );

    return NextResponse.json({
      ok: true,
      data: {
        runId,
        processed,
        succeeded,
        failed,
        batchSize: BATCH_SIZE,
        durationMs,
        results,
      },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Domain reconciliation failed";
    console.error("Domain reconciliation: fatal error", error);
    return NextResponse.json(
      { ok: false, error: msg },
      { status: 500 }
    );
  } finally {
    // Always release the lock if we acquired one.
    // Completion errors must not hide the original processing error.
    if (runId && lockToken) {
      try {
        const supabase = createServiceClient();
        await supabase.rpc("complete_domain_reconciliation_run", {
          p_run_id: runId,
          p_status: completionError ? "failed" : "succeeded",
          p_lock_token: lockToken,
        });
      } catch (completeError) {
        console.error("Domain reconciliation: failed to complete run", completeError);
      }
    }
  }
}
