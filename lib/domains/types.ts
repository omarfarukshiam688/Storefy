export type HostnameType = "apex" | "www";

export type OwnershipStatus = "pending" | "verified" | "failed" | "expired";
export type ConnectionStatus = "pending" | "connected" | "failed" | "disabled" | "removed";
export type DnsStatus = "pending" | "valid" | "invalid" | "unknown";
export type SslStatus = "pending" | "ready" | "failed";
export type ProvisioningStatus = "not_started" | "in_progress" | "provisioned" | "retryable_failure" | "unknown_outcome" | "reconciliation_required";

export interface TenantDomain {
  id: string;
  tenant_id: string;
  normalized_hostname: string;
  hostname_type: HostnameType;
  ownership_status: OwnershipStatus;
  connection_status: ConnectionStatus;
  dns_status: DnsStatus;
  ssl_status: SslStatus;
  is_primary: boolean;
  domain_group_id: string | null;
  verification_token_hash: string | null;
  verification_expires_at: string | null;
  verified_at: string | null;
  connected_at: string | null;
  ssl_ready_at: string | null;
  removed_at: string | null;
  provider_reference: string | null;
  created_at: string;
  updated_at: string;
  provisioning_status: ProvisioningStatus;
  provisioning_claim_id: string | null;
  provisioning_fence_token: number;
  provisioning_claim_expires_at: string | null;
  provisioning_started_at: string | null;
  provisioning_completed_at: string | null;
  provisioning_error: string | null;
  provisioning_retry_count: number;
}

export interface DnsRecord {
  type: string;
  name: string;
  value: string;
  ttl?: number;
}

export interface ProviderDomain {
  id: string;
  name: string;
}

export interface ProviderDomainStatus {
  configured: boolean;
  dnsValid: boolean;
  sslReady: boolean;
  providerReference: string | null;
  error?: string;
}
