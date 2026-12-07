import type { DnsRecord, ProviderDomainStatus } from "./types";

export interface HostingProviderAdapter {
  addDomain(hostname: string): Promise<{ providerReference: string; requiredDnsRecords: DnsRecord[] }>;
  removeDomain(providerReference: string): Promise<void>;
  getRequiredDnsRecords(hostname: string): Promise<DnsRecord[]>;
  checkDomainConfig(providerReference: string): Promise<ProviderDomainStatus>;
  checkSsl(providerReference: string): Promise<{ ready: boolean; error?: string }>;
}

export class MockHostingProviderAdapter implements HostingProviderAdapter {
  async addDomain(hostname: string) {
    return { providerReference: `mock:${hostname}`, requiredDnsRecords: [] };
  }
  async removeDomain() {}
  async getRequiredDnsRecords() {
    return [];
  }
  async checkDomainConfig() {
    return { configured: false, dnsValid: false, sslReady: false, providerReference: null };
  }
  async checkSsl() {
    return { ready: false };
  }
}
