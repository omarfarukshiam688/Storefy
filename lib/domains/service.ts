import { createServiceClient } from "@/lib/supabase/admin";
import { getHostingProviderAdapter } from "./provider";
import { normalizeHostname, classifyHostname, getVerificationRecordName } from "./hostname";
import { getTenantPlan } from "@/lib/plans";
import type { TenantDomain, DnsRecord, ProvisioningStatus } from "./types";
import type { Plan } from "@/types";
import { ProviderError } from "./providers/render-provider";

export async function assertEntitlement(plan: Plan | null) {
  const features = (plan?.features ?? {}) as { custom_domain?: boolean };
  if (features.custom_domain !== true) throw new Error("Custom domain not available on current plan");
}

export async function listDomains(tenantId: string): Promise<TenantDomain[]> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("tenant_domains")
    .select("*")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as TenantDomain[];
}

export async function getDomain(tenantId: string, domainId: string): Promise<TenantDomain | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("tenant_domains")
    .select("*")
    .eq("id", domainId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as TenantDomain | null;
}

export async function addDomain(tenantId: string, hostname: string): Promise<{ domain: TenantDomain; verificationChallenge: string }> {
  const plan = await getTenantPlan(tenantId);
  assertEntitlement(plan);

  const normalized = normalizeHostname(hostname);
  const type = classifyHostname(normalized);
  if (!type) throw new Error("Unsupported hostname");

  const supabase = createServiceClient();

  const { data: existing } = await supabase
    .from("tenant_domains")
    .select("id")
    .eq("normalized_hostname", normalized)
    .maybeSingle();
  if (existing) throw new Error("Domain already registered");

  const challenge = crypto.randomUUID();
  const hash = await hashChallenge(challenge);
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from("tenant_domains")
    .insert({
      tenant_id: tenantId,
      normalized_hostname: normalized,
      hostname_type: type,
      ownership_status: "pending",
      connection_status: "pending",
      dns_status: "pending",
      ssl_status: "pending",
      provisioning_status: "not_started",
      provisioning_fence_token: 0,
      verification_token_hash: hash,
      verification_expires_at: expires,
    })
    .select("*")
    .single();

  if (error) throw error;
  return { domain: data as TenantDomain, verificationChallenge: challenge };
}

export async function hashChallenge(value: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function removeDomain(tenantId: string, domainId: string): Promise<{ status: "removed" | "pending"; provider_reference: string | null }> {
  const supabase = createServiceClient();
  const { data: domain } = await supabase
    .from("tenant_domains")
    .select("*")
    .eq("id", domainId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!domain) throw new Error("Domain not found");

  // Do not allow removal while provisioning is in progress
  if (domain.provisioning_status === "in_progress") {
    throw new Error("Cannot remove domain while provisioning is in progress");
  }

  const adapter = getHostingProviderAdapter();
  if (domain.provider_reference) {
    try {
      await adapter.removeDomain(domain.provider_reference);
      await supabase
        .from("tenant_domains")
        .update({ 
          connection_status: "removed", 
          removed_at: new Date().toISOString(),
          provisioning_status: "not_started",
          provisioning_claim_id: null,
          provisioning_fence_token: 0,
          provisioning_claim_expires_at: null,
          provisioning_started_at: null,
          provisioning_completed_at: new Date().toISOString(),
        })
        .eq("id", domainId);
      return { status: "removed", provider_reference: null };
    } catch (error) {
      await supabase
        .from("tenant_domains")
        .update({
          connection_status: "pending",
          dns_status: "invalid",
          ssl_status: "failed",
          provider_reference: domain.provider_reference,
          updated_at: new Date().toISOString(),
        })
        .eq("id", domainId);
      return { status: "pending", provider_reference: domain.provider_reference };
    }
  } else {
    await supabase
      .from("tenant_domains")
      .update({ 
        connection_status: "removed", 
        removed_at: new Date().toISOString(),
        provisioning_status: "not_started",
        provisioning_claim_id: null,
        provisioning_fence_token: 0,
        provisioning_claim_expires_at: null,
        provisioning_started_at: null,
        provisioning_completed_at: new Date().toISOString(),
      })
      .eq("id", domainId);
    return { status: "removed", provider_reference: null };
  }
}

export async function rotateChallenge(tenantId: string, domainId: string): Promise<{ verificationChallenge: string; expiresAt: string }> {
  const supabase = createServiceClient();
  const { data: domain } = await supabase
    .from("tenant_domains")
    .select("*")
    .eq("id", domainId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!domain) throw new Error("Domain not found");
  if (domain.ownership_status === "verified") throw new Error("Already verified");
  if (domain.removed_at) throw new Error("Removed domain");

  const challenge = crypto.randomUUID();
  const hash = await hashChallenge(challenge);
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  await supabase
    .from("tenant_domains")
    .update({
      verification_token_hash: hash,
      verification_expires_at: expires,
      ownership_status: "pending",
    })
    .eq("id", domainId);

  return { verificationChallenge: challenge, expiresAt: expires };
}

export async function verifyOwnership(tenantId: string, domainId: string): Promise<{ status: "verified" | "pending" | "expired" }> {
  const { timingSafeEqual } = await import("node:crypto");
  const dns = await import("node:dns/promises");
  
  const supabase = createServiceClient();
  const { data: domain } = await supabase
    .from("tenant_domains")
    .select("*")
    .eq("id", domainId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!domain) throw new Error("Domain not found");

  if (domain.verification_expires_at && new Date(domain.verification_expires_at) < new Date()) {
    await supabase.from("tenant_domains").update({ ownership_status: "expired", verification_token_hash: null }).eq("id", domainId);
    return { status: "expired" };
  }
  if (domain.ownership_status === "verified") {
    return { status: "verified" };
  }

  let txts: string[][];
  try {
    txts = await Promise.race([
      dns.resolveTxt(getVerificationRecordName(domain.normalized_hostname)),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("DNS lookup timeout")), 5000)),
    ]);
  } catch {
    txts = [];
  }
  const flat = txts.map((t) => t.join("")).join(" ").trim();
  const hashed = flat ? await hashChallenge(flat) : "";
  const verified =
    !!domain.verification_token_hash &&
    hashed.length === domain.verification_token_hash.length &&
    timingSafeEqual(Buffer.from(hashed, "hex"), Buffer.from(domain.verification_token_hash, "hex"));

  if (verified) {
    await supabase
      .from("tenant_domains")
      .update({ ownership_status: "verified", verified_at: new Date().toISOString(), verification_token_hash: null })
      .eq("id", domainId);
    return { status: "verified" };
  }
  return { status: "pending" };
}

export async function updateDomainStatus(
  tenantId: string,
  domainId: string,
  updates: {
    connection_status?: TenantDomain["connection_status"];
    dns_status?: TenantDomain["dns_status"];
    ssl_status?: TenantDomain["ssl_status"];
    provider_reference?: string;
  }
): Promise<TenantDomain> {
  const supabase = createServiceClient();
  const updateData: Partial<TenantDomain> = { ...updates };
  
  if (updates.connection_status === "connected" && !updateData.connected_at) {
    updateData.connected_at = new Date().toISOString();
  }
  if (updates.ssl_status === "ready" && !updateData.ssl_ready_at) {
    updateData.ssl_ready_at = new Date().toISOString();
  }

  const { data, error } = await supabase
    .from("tenant_domains")
    .update(updateData)
    .eq("id", domainId)
    .eq("tenant_id", tenantId)
    .select("*")
    .single();
  if (error) throw error;
  return data as TenantDomain;
}

export async function refreshDomainStatus(tenantId: string, domainId: string): Promise<TenantDomain> {
  const supabase = createServiceClient();
  const { data: domain } = await supabase
    .from("tenant_domains")
    .select("*")
    .eq("id", domainId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!domain) throw new Error("Domain not found");
  if (domain.removed_at) throw new Error("Removed domain");

  const adapter = getHostingProviderAdapter();
  const status = await adapter.checkDomainConfig(domain.provider_reference ?? `mock:${domain.normalized_hostname}`);
  const ssl = await adapter.checkSsl(domain.provider_reference ?? `mock:${domain.normalized_hostname}`);

  const updates: Partial<TenantDomain> = {
    connection_status: status.configured ? "connected" : "pending",
    dns_status: status.dnsValid ? "valid" : "invalid",
    ssl_status: ssl.ready ? "ready" : "failed",
    provider_reference: status.providerReference ?? domain.provider_reference,
  };

  if (status.configured && !domain.connected_at) updates.connected_at = new Date().toISOString();
  if (ssl.ready && !domain.ssl_ready_at) updates.ssl_ready_at = new Date().toISOString();
  if (status.error) updates.connection_status = "failed";

  const { data, error } = await supabase
    .from("tenant_domains")
    .update(updates)
    .eq("id", domainId)
    .select("*")
    .single();
  if (error) throw error;
  return data as TenantDomain;
}

export async function getRequiredDnsRecords(hostname: string): Promise<DnsRecord[]> {
  const adapter = getHostingProviderAdapter();
  return adapter.getRequiredDnsRecords(hostname);
}

export async function setPrimary(tenantId: string, domainId: string) {
  const plan = await getTenantPlan(tenantId);
  assertEntitlement(plan);
  const supabase = createServiceClient();
  const { data: domain } = await supabase
    .from("tenant_domains")
    .select("*")
    .eq("id", domainId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!domain) throw new Error("Domain not found");
  if (domain.removed_at) throw new Error("Removed domain cannot be primary");
  if (domain.ownership_status !== "verified") throw new Error("Domain not verified");
  if (domain.connection_status !== "connected") throw new Error("Domain not connected");
  if (domain.dns_status !== "valid") throw new Error("DNS not valid");
  if (domain.ssl_status !== "ready") throw new Error("SSL not ready");

  const { error } = await supabase.rpc("set_primary_domain", {
    p_tenant_id: tenantId,
    p_domain_id: domainId,
  });
  if (error) throw error;
}

export async function handlePlanDowngrade(tenantId: string, newPlanFeatures: Record<string, unknown>) {
  const hasCustomDomain = (newPlanFeatures as { custom_domain?: boolean }).custom_domain === true;
  if (hasCustomDomain) return;

  const supabase = createServiceClient();
  const { data: domains } = await supabase
    .from("tenant_domains")
    .select("*")
    .eq("tenant_id", tenantId)
    .is("removed_at", null);

  if (!domains || domains.length === 0) return;

  const adapter = getHostingProviderAdapter();
  for (const domain of domains) {
    if (domain.provider_reference) {
      try {
        await adapter.removeDomain(domain.provider_reference);
        await supabase
          .from("tenant_domains")
          .update({
            connection_status: "disabled",
            dns_status: "invalid",
            ssl_status: "failed",
            provider_reference: null,
            provisioning_status: "not_started",
            provisioning_claim_id: null,
            provisioning_fence_token: 0,
            provisioning_claim_expires_at: null,
            provisioning_started_at: null,
            provisioning_completed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", domain.id);
      } catch (error) {
        await supabase
          .from("tenant_domains")
          .update({
            connection_status: "pending",
            dns_status: "invalid",
            ssl_status: "failed",
            updated_at: new Date().toISOString(),
          })
          .eq("id", domain.id);
      }
    } else {
      await supabase
        .from("tenant_domains")
        .update({
          connection_status: "disabled",
          dns_status: "invalid",
          ssl_status: "failed",
          provisioning_status: "not_started",
          provisioning_claim_id: null,
          provisioning_fence_token: 0,
          provisioning_claim_expires_at: null,
          provisioning_started_at: null,
          provisioning_completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", domain.id);
    }
  }
}

// ============================================================
// PROVISIONING CLAIM MECHANISM & STATE MACHINE
// ============================================================

const PROVISIONING_CLAIM_TTL_MINUTES = 5;

export interface ProvisioningClaim {
  claimId: string;
  fenceToken: number;
}

export interface ProvisioningResult {
  status: "provisioned" | "retryable_failure" | "unknown_outcome" | "reconciliation_required";
  providerReference?: string;
  error?: string;
}

/**
 * Atomically acquire a provisioning claim.
 * Increments provisioning_fence_token, sets status to in_progress, and
 * records claim metadata in a single conditional UPDATE.
 * Returns claim details if successful, null if claim not acquired.
 */
export async function acquireProvisioningClaim(tenantId: string, domainId: string): Promise<ProvisioningClaim | null> {
  const supabase = createServiceClient();
  const claimId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + PROVISIONING_CLAIM_TTL_MINUTES * 60 * 1000).toISOString();
  const startedAt = now.toISOString();

  // Atomically acquire claim via server-side RPC.
  // Single conditional UPDATE with RETURNING - increments fence token,
  // sets status to in_progress, and records claim metadata. No separate
  // SELECT, so two concurrent calls cannot both receive the same token.
  const { data, error } = await supabase.rpc("acquire_provisioning_claim", {
    p_domain_id: domainId,
    p_tenant_id: tenantId,
    p_claim_id: claimId,
    p_expires_at: expiresAt,
    p_started_at: startedAt,
  });

  if (error || data == null) return null;
  return { claimId, fenceToken: data as number };
}

/**
 * Atomically acquire a reconciliation claim (fence token) for a domain.
 * Each call increments provisioning_fence_token by 1 via a single
 * conditional UPDATE with RETURNING. Only the attempt with the current
 * token may subsequently write provisioning state.
 * Returns claim details if successful, null if the domain is not in a
 * reconcilable state.
 */
export async function acquireReconciliationClaim(
  tenantId: string,
  domainId: string
): Promise<{ claimId: string; fenceToken: number } | null> {
  const supabase = createServiceClient();
  const claimId = crypto.randomUUID();

  // Atomically increment fence token via server-side RPC.
  // Single conditional UPDATE with RETURNING - no separate SELECT, so two
  // concurrent calls cannot both receive the same token value.
  const { data, error } = await supabase.rpc("increment_provisioning_fence", {
    p_domain_id: domainId,
    p_tenant_id: tenantId,
  });

  if (error || data == null) return null;

  return { claimId, fenceToken: data as number };
}

/**
 * Release claim on successful provisioning.
 * Must match claim ID and fence token exactly.
 */
export async function releaseProvisioningClaimSuccess(
  tenantId: string,
  domainId: string,
  claimId: string,
  fenceToken: number,
  providerReference: string
): Promise<boolean> {
  const supabase = createServiceClient();
  const completedAt = new Date().toISOString();

  const { data, error } = await supabase
    .from("tenant_domains")
    .update({
      provisioning_status: "provisioned",
      provider_reference: providerReference,
      provisioning_claim_id: null,
      provisioning_claim_expires_at: null,
      provisioning_completed_at: new Date().toISOString(),
      provisioning_error: null,
    })
    .eq("id", domainId)
    .eq("tenant_id", tenantId)
    .eq("provisioning_claim_id", claimId)
    .eq("provisioning_fence_token", fenceToken)
    .eq("provisioning_status", "in_progress")
    .gt("provisioning_claim_expires_at", new Date().toISOString())
    .select("id")
    .single();

  return !error && !!data;
}

/**
 * Release claim on definitive failure (provider confirms no resource created).
 * Safe to return to not_started for retry.
 * 
 * Only call when ProviderError.isDefinitive() is true.
 * Definitive: 400 (validation), 401 (unauthorized), 403 (forbidden), 404 (not found).
 * NOT definitive: 409 (conflict), 422 (unprocessable), 429 (rate limit), 5xx, timeout, network.
 */
export async function releaseProvisioningClaimDefinitiveFailure(
  tenantId: string,
  domainId: string,
  claimId: string,
  fenceToken: number,
  errorMessage: string
): Promise<boolean> {
  const supabase = createServiceClient();

  const { error } = await supabase
    .from("tenant_domains")
    .update({
      provisioning_status: "retryable_failure",
      provisioning_claim_id: null,
      provisioning_claim_expires_at: null,
      provisioning_error: errorMessage,
      provisioning_completed_at: new Date().toISOString(),
    })
    .eq("id", domainId)
    .eq("tenant_id", tenantId)
    .eq("provisioning_claim_id", claimId)
    .eq("provisioning_fence_token", fenceToken)
    .eq("provisioning_status", "in_progress");

  return !error;
}

/**
 * Release claim on uncertain failure (timeout, 5xx, crash, claim expiry, 409, 422, 429).
 * Transitions to unknown_outcome - requires reconciliation before retry.
 * 
 * Call when ProviderError.isDefinitive() is false, or for non-provider errors.
 * This includes: conflict (409), unprocessable (422), rate limit (429),
 * timeout (408), server errors (5xx), network failures, malformed success responses.
 * Reconciliation MUST happen before retrying to avoid duplicate resource creation.
 */
export async function releaseProvisioningClaimUnknownOutcome(
  tenantId: string,
  domainId: string,
  claimId: string,
  fenceToken: number,
  errorMessage: string
): Promise<boolean> {
  const supabase = createServiceClient();

  const { error } = await supabase
    .from("tenant_domains")
    .update({
      provisioning_status: "unknown_outcome",
      provisioning_claim_id: null,
      provisioning_claim_expires_at: null,
      provisioning_error: errorMessage,
      provisioning_completed_at: new Date().toISOString(),
    })
    .eq("id", domainId)
    .eq("tenant_id", tenantId)
    .eq("provisioning_claim_id", claimId)
    .eq("provisioning_fence_token", fenceToken)
    .eq("provisioning_status", "in_progress")
    .gt("provisioning_claim_expires_at", new Date().toISOString());

  return !error;
}

/**
 * Check if a claim has expired and transition to unknown_outcome if so.
 * Called by reconciliation or before new claim acquisition.
 */
export async function checkAndExpireClaim(tenantId: string, domainId: string): Promise<void> {
  const supabase = createServiceClient();

  // First select the domain to check if it's in_progress with expired claim
  const { data: domain } = await supabase
    .from("tenant_domains")
    .select("id, provisioning_status, provisioning_claim_id, provisioning_fence_token, provisioning_claim_expires_at")
    .eq("id", domainId)
    .eq("tenant_id", tenantId)
    .single();

  if (!domain) return;

  if (
    domain.provisioning_status === "in_progress" &&
    domain.provisioning_claim_expires_at &&
    new Date(domain.provisioning_claim_expires_at) < new Date()
  ) {
    const query = supabase
      .from("tenant_domains")
      .update({
        provisioning_status: "unknown_outcome",
        provisioning_claim_id: null,
        provisioning_claim_expires_at: null,
        provisioning_error: "Provisioning claim expired",
        provisioning_completed_at: new Date().toISOString(),
      })
      .eq("id", domainId)
      .eq("tenant_id", tenantId)
      .eq("provisioning_status", "in_progress")
      .eq("provisioning_fence_token", domain.provisioning_fence_token);

    if (domain.provisioning_claim_id) {
      await query.eq("provisioning_claim_id", domain.provisioning_claim_id);
    } else {
      await query.is("provisioning_claim_id", null);
    }
  }
}

/**
 * Reconcile provisioning state with Render.
 * Called when status is unknown_outcome or reconciliation_required.
 * Returns the reconciled status and provider reference if found.
 */
export async function reconcileProvisioning(tenantId: string, domainId: string): Promise<ProvisioningResult> {
  const supabase = createServiceClient();
  
  // First check if claim has expired and transition if needed
  await checkAndExpireClaim(tenantId, domainId);

  const { data: domain } = await supabase
    .from("tenant_domains")
    .select("*")
    .eq("id", domainId)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (!domain) {
    return { status: "unknown_outcome", error: "Domain not found" };
  }

  // If already provisioned, return success
  if (domain.provisioning_status === "provisioned" && domain.provider_reference) {
    return { status: "provisioned", providerReference: domain.provider_reference };
  }

  // Acquire reconciliation claim (fence token) before calling provider.
  // Only the attempt with the current fence token may write provisioning state.
  const claim = await acquireReconciliationClaim(tenantId, domainId);
  if (!claim) {
    return { status: "reconciliation_required", error: "Domain not in reconcilable state; cannot acquire reconciliation claim" };
  }

  const adapter = getHostingProviderAdapter();
  
  // Check existing Render resources for this hostname
  try {
    const domains = await adapter.listDomains();
    const match = domains.find(d => d.name.toLowerCase() === domain.normalized_hostname.toLowerCase());
    
    if (match) {
      // Found matching resource - adopt it
      // Only update if domain is in a reconcilable state AND fence token matches.
      // Stale attempts (from timed-out or overlapping reconciliation calls) fail
      // the fence token check and cannot overwrite newer state.
      const { data, error } = await supabase
        .from("tenant_domains")
        .update({
          provisioning_status: "provisioned",
          provider_reference: match.id,
          provisioning_claim_id: null,
          provisioning_claim_expires_at: null,
          provisioning_completed_at: new Date().toISOString(),
          provisioning_error: null,
          last_reconciled_at: new Date().toISOString(),
        })
        .eq("id", domainId)
        .eq("tenant_id", tenantId)
        .eq("provisioning_fence_token", claim.fenceToken)
        .in("provisioning_status", ["unknown_outcome", "reconciliation_required", "in_progress"])
        .select("id")
        .single();
      
      if (error || !data) {
        // No row updated - domain was in a non-reconcilable state or fence token mismatch
        // (stale attempt). Still mark reconciliation as attempted so the domain
        // doesn't starve, but only if fence token still matches.
        await supabase
          .from("tenant_domains")
          .update({ last_reconciled_at: new Date().toISOString() })
          .eq("id", domainId)
          .eq("tenant_id", tenantId)
          .eq("provisioning_fence_token", claim.fenceToken);
        return { 
          status: "reconciliation_required", 
          error: "Domain not in reconcilable state or stale claim; cannot adopt provider resource" 
        };
      }
      
      return { status: "provisioned", providerReference: match.id };
    }
  } catch (error) {
    // If we can't check Render, stay in unknown_outcome.
    // Still mark reconciliation as attempted so the domain doesn't starve,
    // but only if fence token still matches.
    await supabase
      .from("tenant_domains")
      .update({ last_reconciled_at: new Date().toISOString() })
      .eq("id", domainId)
      .eq("tenant_id", tenantId)
      .eq("provisioning_fence_token", claim.fenceToken);
    return { 
      status: "reconciliation_required", 
      error: error instanceof Error ? error.message : "Failed to check Render resources" 
    };
  }

  // No matching resource found - cannot prove absence due to potential listing staleness
  // Stay in reconciliation_required, do NOT auto-retry.
  await supabase
    .from("tenant_domains")
    .update({ last_reconciled_at: new Date().toISOString() })
    .eq("id", domainId)
    .eq("tenant_id", tenantId)
    .eq("provisioning_fence_token", claim.fenceToken);
  return { 
    status: "reconciliation_required", 
    error: "No matching resource found in Render; listing may be stale" 
  };
}

/**
 * Start provisioning after ownership verification.
 * Acquires claim, calls Render, updates DB.
 * Returns the provisioning result.
 */
export async function provisionDomain(tenantId: string, domainId: string): Promise<ProvisioningResult> {
  const supabase = createServiceClient();

  // Check domain state first
  const { data: domain } = await supabase
    .from("tenant_domains")
    .select("*")
    .eq("id", domainId)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (!domain) {
    return { status: "unknown_outcome", error: "Domain not found" };
  }

  if (domain.removed_at) {
    return { status: "unknown_outcome", error: "Removed domain" };
  }

  if (domain.ownership_status !== "verified") {
    return { status: "retryable_failure", error: "Ownership not verified" };
  }

  // If already provisioned, return current state
  if (domain.provisioning_status === "provisioned" && domain.provider_reference) {
    return { status: "provisioned", providerReference: domain.provider_reference };
  }

  // If reconciliation required, try reconciliation first
  if (domain.provisioning_status === "reconciliation_required") {
    return await reconcileProvisioning(tenantId, domainId);
  }

  // If unknown_outcome, try reconciliation first
  if (domain.provisioning_status === "unknown_outcome") {
    return await reconcileProvisioning(tenantId, domainId);
  }

  // If already in progress, don't start another
  if (domain.provisioning_status === "in_progress") {
    return { status: "unknown_outcome", error: "Provisioning already in progress" };
  }

  // Acquire provisioning claim
  const claim = await acquireProvisioningClaim(tenantId, domainId);
  if (!claim) {
    return { status: "unknown_outcome", error: "Could not acquire provisioning claim" };
  }

  try {
    // Get the domain hostname
    const { data: freshDomain } = await supabase
      .from("tenant_domains")
      .select("normalized_hostname")
      .eq("id", domainId)
      .eq("tenant_id", tenantId)
      .single();

    if (!freshDomain) {
      await releaseProvisioningClaimUnknownOutcome(tenantId, domainId, claim.claimId, claim.fenceToken, "Domain not found during provisioning");
      return { status: "unknown_outcome", error: "Domain not found" };
    }

    // Call Render to provision
    const adapter = getHostingProviderAdapter();
    const result = await adapter.addDomain(freshDomain.normalized_hostname);

    // Success - release claim with provider reference
    const success = await releaseProvisioningClaimSuccess(tenantId, domainId, claim.claimId, claim.fenceToken, result.providerReference);
    
    if (!success) {
      // Claim was stolen or expired - reconcile
      return await reconcileProvisioning(tenantId, domainId);
    }

    return { status: "provisioned", providerReference: result.providerReference };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    
    // Determine error classification using structured ProviderError
    // Only definitive errors (provider confirms no resource created) are retryable.
    // Conflict/unknown errors require reconciliation before any retry.
    const isDefinitive = error instanceof ProviderError && error.isDefinitive();
    
    if (isDefinitive) {
      // Definitive failure - provider confirms no resource was created, safe to retry
      await releaseProvisioningClaimDefinitiveFailure(tenantId, domainId, claim.claimId, claim.fenceToken, errorMessage);
      return { status: "retryable_failure", error: errorMessage };
    } else {
      // Uncertain outcome - timeout, 5xx, network error, 409, 422, 429, malformed success, etc.
      // Requires reconciliation before any retry attempt.
      await releaseProvisioningClaimUnknownOutcome(tenantId, domainId, claim.claimId, claim.fenceToken, errorMessage);
      return { status: "unknown_outcome", error: errorMessage };
    }
  }
}

/**
 * Get provisioning status for polling.
 */
export async function getProvisioningStatus(tenantId: string, domainId: string): Promise<{
  provisioningStatus: ProvisioningStatus;
  providerReference: string | null;
  error: string | null;
  claimExpiresAt: string | null;
}> {
  const supabase = createServiceClient();
  const { data: domain } = await supabase
    .from("tenant_domains")
    .select("provisioning_status, provider_reference, provisioning_error, provisioning_claim_expires_at")
    .eq("id", domainId)
    .eq("tenant_id", tenantId)
    .single();

  if (!domain) {
    return { provisioningStatus: "not_started", providerReference: null, error: "Domain not found", claimExpiresAt: null };
  }

  return {
    provisioningStatus: domain.provisioning_status,
    providerReference: domain.provider_reference,
    error: domain.provisioning_error,
    claimExpiresAt: domain.provisioning_claim_expires_at,
  };
}

export async function getDomainProvisioningStatus(tenantId: string, domainId: string): Promise<TenantDomain | null> {
  return getDomain(tenantId, domainId);
}