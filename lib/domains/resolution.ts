import { createServiceClient } from "@/lib/supabase/admin";
import type { Tenant } from "@/types";
import { normalizeHostname, isSupportedCustomHostname } from "./hostname";

export async function getTenantByDomain(hostname: string): Promise<Tenant | null> {
  const normalized = normalizeHostname(hostname);
  if (!isSupportedCustomHostname(normalized)) return null;

  // Service-role access is required because domain resolution happens before user auth.
  // Hostname is normalized/validated before lookup; only active domains resolve.
  const supabase = createServiceClient();

  const { data: domain, error } = await supabase
    .from("tenant_domains")
    .select("tenant_id, ownership_status, connection_status, dns_status, ssl_status, removed_at")
    .eq("normalized_hostname", normalized)
    .maybeSingle();

  if (error || !domain) return null;
  if (domain.removed_at) return null;
  if (domain.ownership_status !== "verified") return null;
  if (domain.connection_status !== "connected") return null;
  if (domain.dns_status !== "valid") return null;
  if (domain.ssl_status !== "ready") return null;

  const { data: tenant, error: tenantError } = await supabase
    .from("tenants")
    .select("*")
    .eq("id", domain.tenant_id)
    .eq("is_active", true)
    .maybeSingle();

  if (tenantError || !tenant) return null;

  // Plan entitlement check
  const { data: plan } = await supabase
    .from("plans")
    .select("features")
    .eq("id", tenant.plan_id)
    .maybeSingle();

  const features = (plan?.features ?? {}) as { custom_domain?: boolean };
  if (features.custom_domain !== true) return null;

  return tenant as Tenant;
}
