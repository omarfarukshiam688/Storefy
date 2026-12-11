import type { DnsRecord, ProviderDomain, ProviderDomainStatus } from "./types";
import { validateServerEnv } from "@/lib/env";
import { createRenderProviderAdapter } from "./providers/render-provider";

export interface HostingProviderAdapter {
  addDomain(hostname: string): Promise<{ providerReference: string; requiredDnsRecords: DnsRecord[] }>;
  removeDomain(providerReference: string): Promise<void>;
  getRequiredDnsRecords(hostname: string): Promise<DnsRecord[]>;
  checkDomainConfig(providerReference: string): Promise<ProviderDomainStatus>;
  checkSsl(providerReference: string): Promise<{ ready: boolean; error?: string }>;
  listDomains(): Promise<ProviderDomain[]>;
}

let _adapter: HostingProviderAdapter | null = null;

function createMockAdapter(): HostingProviderAdapter {
  return new MockHostingProviderAdapterImpl();
}

function createRenderAdapter(): HostingProviderAdapter {
  const env = validateServerEnv();
  if (env.HOSTING_PROVIDER === "render") {
    // If HOSTING_PROVIDER is render, Render config MUST be valid;
    // never silently fall back to Mock in a Render deployment.
    return createRenderProviderAdapter();
  }
  // If HOSTING_PROVIDER is not render, fall back to Mock.
  return createMockAdapter();
}

export function getHostingProviderAdapter(): HostingProviderAdapter {
  if (!_adapter) {
    _adapter = createRenderAdapter();
  }
  return _adapter;
}

export function setHostingProviderAdapter(adapter: HostingProviderAdapter) {
  _adapter = adapter;
}

export function resetHostingProviderAdapter() {
  _adapter = null;
}

/**
 * In-memory mock provider resource for testing.
 */
export interface MockProviderResource {
  id: string;
  name: string;
  domainType: "apex" | "subdomain";
  status: "pending" | "active" | "failed" | "deleted";
  verificationStatus: "verified" | "unverified";
  sslStatus: "pending" | "active" | "failed";
}

/**
 * Mock hosting provider adapter with in-memory registry for reconciliation testing.
 * 
 * Test isolation: each test should create its own MockHostingProviderAdapterImpl instance
 * or call resetMockRegistry() between tests to avoid state leakage.
 * 
 * Supports test scenarios:
 * - Successful provisioning (addDomain -> listDomains returns resource)
 * - Existing resource/conflict (pre-populate registry, addDomain throws)
 * - Provider timeout after resource creation (addDomain succeeds but caller fails)
 * - Unknown outcome followed by reconciliation (listDomains finds resource)
 * - Removal and subsequent listing (removeDomain -> listDomains empty)
 */
export class MockHostingProviderAdapterImpl implements HostingProviderAdapter {
  private registry = new Map<string, MockProviderResource>();

  /**
   * Reset the in-memory registry. Call between tests for isolation.
   */
  resetMockRegistry(): void {
    this.registry.clear();
  }

  /**
   * Get current registry size for test assertions.
   */
  getMockRegistrySize(): number {
    return this.registry.size;
  }

  /**
   * Pre-populate registry with a mock resource for conflict/reconciliation testing.
   */
  seedMockResource(resource: MockProviderResource): void {
    this.registry.set(resource.name.toLowerCase(), resource);
  }

  /**
   * Remove a resource from registry (simulates external deletion).
   */
  removeMockResource(name: string): boolean {
    return this.registry.delete(name.toLowerCase());
  }

  async addDomain(hostname: string): Promise<{ providerReference: string; requiredDnsRecords: DnsRecord[] }> {
    const normalized = hostname.toLowerCase().trim();
    
    // Simulate conflict if resource already exists
    if (this.registry.has(normalized)) {
      const error = new Error(`Domain already exists: ${normalized}`) as Error & { statusCode?: number };
      error.statusCode = 409;
      throw error;
    }
    
    const domainType = normalized.startsWith("www.") ? "subdomain" : "apex";
    const providerReference = `mock:${normalized}`;
    
    const resource: MockProviderResource = {
      id: providerReference,
      name: normalized,
      domainType,
      status: "active",
      verificationStatus: "verified",
      sslStatus: "active",
    };
    
    this.registry.set(normalized, resource);
    
    const records = this.getRequiredDnsRecordsForDomain(normalized, domainType);
    
    return {
      providerReference,
      requiredDnsRecords: records,
    };
  }

  async removeDomain(providerReference: string): Promise<void> {
    // Find resource by provider reference (mock:<hostname>)
    const mockPrefix = "mock:";
    if (providerReference.startsWith(mockPrefix)) {
      const hostname = providerReference.slice(mockPrefix.length);
      this.registry.delete(hostname.toLowerCase());
    }
  }

  async getRequiredDnsRecords(hostname: string): Promise<DnsRecord[]> {
    const normalized = hostname.toLowerCase().trim();
    const resource = this.registry.get(normalized);
    const domainType = resource?.domainType ?? (normalized.startsWith("www.") ? "subdomain" : "apex");
    return this.getRequiredDnsRecordsForDomain(normalized, domainType);
  }

  private getRequiredDnsRecordsForDomain(hostname: string, domainType: "apex" | "subdomain"): DnsRecord[] {
    if (domainType === "apex") {
      return [
        { type: "A", name: "@", value: "216.24.57.1", ttl: 3600 },
      ];
    }
    const subdomainName = hostname.startsWith("www.") ? "www" : hostname;
    return [
      { type: "CNAME", name: subdomainName, value: "cname.storefy.io", ttl: 3600 },
    ];
  }

  async checkDomainConfig(providerReference: string): Promise<ProviderDomainStatus> {
    const mockPrefix = "mock:";
    if (providerReference.startsWith(mockPrefix)) {
      const hostname = providerReference.slice(mockPrefix.length);
      const resource = this.registry.get(hostname.toLowerCase());
      if (resource) {
        return {
          configured: resource.status === "active",
          dnsValid: resource.verificationStatus === "verified",
          sslReady: resource.sslStatus === "active",
          providerReference: resource.id,
          error: resource.status === "failed" ? "Domain configuration failed" : undefined,
        };
      }
    }
    return { configured: false, dnsValid: false, sslReady: false, providerReference: null, error: "Domain not found on provider" };
  }

  async checkSsl(providerReference: string): Promise<{ ready: boolean; error?: string }> {
    const mockPrefix = "mock:";
    if (providerReference.startsWith(mockPrefix)) {
      const hostname = providerReference.slice(mockPrefix.length);
      const resource = this.registry.get(hostname.toLowerCase());
      if (resource) {
        return {
          ready: resource.sslStatus === "active",
          error: resource.sslStatus === "failed" ? "SSL provisioning failed" : undefined,
        };
      }
    }
    return { ready: false, error: "Domain not found on provider" };
  }

  async listDomains(): Promise<ProviderDomain[]> {
    const domains: ProviderDomain[] = [];
    for (const resource of this.registry.values()) {
      domains.push({ id: resource.id, name: resource.name });
    }
    return domains;
  }
}

export const MockHostingProviderAdapter = MockHostingProviderAdapterImpl;