import { createServiceClient } from "@/lib/supabase/admin";
import { getHostingProviderAdapter } from "./provider";
import { normalizeHostname, classifyHostname, getVerificationRecordName } from "./hostname";
import { getTenantPlan } from "@/lib/plans";
import type { TenantDomain, DnsRecord } from "./types";
import type { Plan } from "@/types";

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

  const adapter = getHostingProviderAdapter();
  if (domain.provider_reference) {
    try {
      await adapter.removeDomain(domain.provider_reference);
      // Provider removal succeeded — now mark the domain removed in Storefy.
      await supabase
        .from("tenant_domains")
        .update({ connection_status: "removed", removed_at: new Date().toISOString() })
        .eq("id", domainId);
      return { status: "removed", provider_reference: null };
    } catch (error) {
      // Render removal failed — do NOT mark the domain removed in Storefy.
      // Preserve the provider reference and set a pending/retryable state
      await supabase
        .from("tenant_domains")
        .update({
          connection_status: "pending",
          dns_status: "invalid",
          ssl_status: "failed",
          provider_reference: domain.provider_reference, // keep for retry
          updated_at: new Date().toISOString(),
        })
        .eq("id", domainId);
      return { status: "pending", provider_reference: domain.provider_reference };
    }
  } else {
    // No provider reference — still remove from Storefy DB.
    await supabase
      .from("tenant_domains")
      .update({ connection_status: "removed", removed_at: new Date().toISOString() })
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
        // Provider removal succeeded — now safely clear the reference.
        await supabase
          .from("tenant_domains")
          .update({
            connection_status: "disabled",
            dns_status: "invalid",
            ssl_status: "failed",
            provider_reference: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", domain.id);
      } catch (error) {
        // Provider removal failed — preserve the provider reference and retain
        // a retryable failure state. Do NOT clear provider_reference.
        await supabase
          .from("tenant_domains")
          .update({
            connection_status: "pending",
            dns_status: "invalid",
            ssl_status: "failed",
            // provider_reference left intact for retry
            updated_at: new Date().toISOString(),
          })
          .eq("id", domain.id);
      }
    } else {
      // No provider reference — domain is already Render‑independent;
      // just mark it disabled so it cannot resolve or be used.
      await supabase
        .from("tenant_domains")
        .update({
          connection_status: "disabled",
          dns_status: "invalid",
          ssl_status: "failed",
          updated_at: new Date().toISOString(),
        })
        .eq("id", domain.id);
    }
  }
}