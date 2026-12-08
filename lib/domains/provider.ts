import type { DnsRecord, ProviderDomainStatus } from "./types";
import { validateServerEnv } from "@/lib/env";
import { createRenderProviderAdapter } from "./providers/render-provider";

export interface HostingProviderAdapter {
  addDomain(hostname: string): Promise<{ providerReference: string; requiredDnsRecords: DnsRecord[] }>;
  removeDomain(providerReference: string): Promise<void>;
  getRequiredDnsRecords(hostname: string): Promise<DnsRecord[]>;
  checkDomainConfig(providerReference: string): Promise<ProviderDomainStatus>;
  checkSsl(providerReference: string): Promise<{ ready: boolean; error?: string }>;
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

export class MockHostingProviderAdapterImpl implements HostingProviderAdapter {
  async addDomain(hostname: string) {
    return { providerReference: `mock:${hostname}`, requiredDnsRecords: [] };
  }
  async removeDomain(_providerReference: string) {}
  async getRequiredDnsRecords(_hostname: string) {
    return [
      { type: "CNAME", name: "@", value: "cname.storefy.io", ttl: 3600 },
      { type: "CNAME", name: "www", value: "cname.storefy.io", ttl: 3600 },
    ];
  }
  async checkDomainConfig(_providerReference: string) {
    return { configured: false, dnsValid: false, sslReady: false, providerReference: null, error: "Provider not configured" };
  }
  async checkSsl(_providerReference: string) {
    return { ready: false, error: "Provider not configured" };
  }
}

export const MockHostingProviderAdapter = MockHostingProviderAdapterImpl;