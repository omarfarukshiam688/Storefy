import { createServiceClient } from "@/lib/supabase/admin";
import { normalizeHostname, classifyHostname } from "./hostname";
import { getTenantPlan } from "@/lib/plans";
import type { TenantDomain } from "./types";

function assertEntitlement(plan: any) {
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

export async function removeDomain(tenantId: string, domainId: string) {
  const supabase = createServiceClient();
  const { data: domain } = await supabase
    .from("tenant_domains")
    .select("*")
    .eq("id", domainId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!domain) throw new Error("Domain not found");
  await supabase
    .from("tenant_domains")
    .update({ connection_status: "removed", removed_at: new Date().toISOString() })
    .eq("id", domainId);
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

  await supabase
    .from("tenant_domains")
    .update({ is_primary: false })
    .eq("tenant_id", tenantId)
    .eq("is_primary", true);
  await supabase
    .from("tenant_domains")
    .update({ is_primary: true })
    .eq("id", domainId);
}
