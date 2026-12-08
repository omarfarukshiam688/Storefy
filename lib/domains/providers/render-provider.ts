import type { DnsRecord, ProviderDomainStatus } from "../types";
import { validateServerEnv } from "@/lib/env";

const RENDER_API_BASE = "https://api.render.com/v1";
const REQUEST_TIMEOUT_MS = 10000;

interface RenderCustomDomain {
  id: string;
  name: string;
  domainType: "apex" | "subdomain";
  publicSuffix: string;
  verificationStatus: "verified" | "unverified";
  status: "pending" | "active" | "failed" | "deleted";
  sslStatus: "pending" | "active" | "failed";
  createdAt: string;
  redirectForName: string | null;
}

interface RenderErrorResponse {
  message: string;
  code?: string;
}

class RenderApiError extends Error {
  status?: number;
  code?: string;
  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = "RenderApiError";
    this.status = status;
    this.code = code;
  }
}

function getRenderConfig() {
  const env = validateServerEnv();
  if (env.HOSTING_PROVIDER !== "render") {
    throw new Error("HOSTING_PROVIDER is not set to render");
  }
  if (!env.RENDER_API_KEY || !env.RENDER_SERVICE_ID || !env.RENDER_SERVICE_HOSTNAME) {
    throw new Error("Render configuration incomplete: RENDER_API_KEY, RENDER_SERVICE_ID, and RENDER_SERVICE_HOSTNAME are required");
  }
  return {
    apiKey: env.RENDER_API_KEY,
    serviceId: env.RENDER_SERVICE_ID,
    serviceHostname: env.RENDER_SERVICE_HOSTNAME,
  };
}

async function renderFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const config = getRenderConfig();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${RENDER_API_BASE}${path}`, {
      ...options,
      headers: {
        "Authorization": `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        "Accept": "application/json",
        ...options.headers,
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      let errorMessage = `Render API error: ${response.status}`;
      try {
        const errorData = await response.json() as RenderErrorResponse;
        errorMessage = errorData.message || errorMessage;
      } catch {
        // Ignore JSON parse errors, use default error message
      }
      throw new RenderApiError(errorMessage, response.status);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return await response.json() as T;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new RenderApiError("Render API request timeout", 408);
    }
    if (error instanceof RenderApiError) {
      throw error;
    }
    throw new RenderApiError(error instanceof Error ? error.message : "Unknown error");
  } finally {
    clearTimeout(timeoutId);
  }
}

export class RenderHostingProviderAdapter {
  private serviceId: string;
  private serviceHostname: string;

  constructor() {
    const config = getRenderConfig();
    this.serviceId = config.serviceId;
    this.serviceHostname = config.serviceHostname;
  }

  async addDomain(hostname: string): Promise<{ providerReference: string; requiredDnsRecords: DnsRecord[] }> {
    const normalized = hostname.toLowerCase().trim();
    
    const response = await renderFetch<RenderCustomDomain[]>(`/services/${this.serviceId}/custom-domains`, {
      method: "POST",
      body: JSON.stringify({ name: normalized }),
    });

    const domain = response[0];
    if (!domain) {
      throw new Error("Render API returned empty response for domain creation");
    }

    const records = this.getRequiredDnsRecordsForDomain(normalized, domain.domainType);
    
    return {
      providerReference: domain.id,
      requiredDnsRecords: records,
    };
  }

  async removeDomain(providerReference: string): Promise<void> {
    await renderFetch(`/services/${this.serviceId}/custom-domains/${providerReference}`, {
      method: "DELETE",
    });
  }

  async getRequiredDnsRecords(hostname: string): Promise<DnsRecord[]> {
    const normalized = hostname.toLowerCase().trim();
    const domains = await this.listDomains();
    const domain = domains.find(d => d.name.toLowerCase() === normalized);
    const domainType = domain?.domainType ?? (normalized.startsWith("www.") ? "subdomain" : "apex");
    return this.getRequiredDnsRecordsForDomain(normalized, domainType);
  }

  private getRequiredDnsRecordsForDomain(hostname: string, domainType: "apex" | "subdomain"): DnsRecord[] {
    if (domainType === "apex") {
      // Apex/root domain: Prefer ANAME/ALIAS pointing to the Render service hostname
      // where supported. For DNS providers without ANAME/ALIAS or CNAME flattening,
      // use A record target 216.24.57.1. Never put a hostname such as
      // service.onrender.com in an A record value.
      // Return A record with IP fallback; if the DNS provider supports ANAME/ALIAS,
      // the merchant should use an ANAME record pointing to <service>.onrender.com.
      return [
        { type: "A", name: "@", value: "216.24.57.1", ttl: 3600 },
        //-www CNAME removed: Render may automatically pair root and www domains
        // and configure redirects. Do not generate a CNAME for apex here.
      ];
    }
    // Subdomain (e.g. www or custom.sub): CNAME to the Render service hostname.
    // For www subdomains, the CNAME name MUST be `www` — do not strip it.
    const subdomainName = hostname.startsWith("www.") ? "www" : hostname;
    return [
      { type: "CNAME", name: subdomainName, value: this.serviceHostname, ttl: 3600 },
    ];
  }

  async checkDomainConfig(providerReference: string): Promise<ProviderDomainStatus> {
    try {
      const domain = await renderFetch<RenderCustomDomain>(`/services/${this.serviceId}/custom-domains/${providerReference}`);
      
      const configured = domain.status === "active";
      const dnsValid = domain.verificationStatus === "verified";
      
      return {
        configured,
        dnsValid,
        sslReady: domain.sslStatus === "active",
        providerReference: domain.id,
        error: domain.status === "failed" ? "Domain configuration failed" : undefined,
      };
    } catch (error) {
      if (error instanceof RenderApiError && error.status === 404) {
        return { configured: false, dnsValid: false, sslReady: false, providerReference: null, error: "Domain not found on provider" };
      }
      throw error;
    }
  }

  async checkSsl(providerReference: string): Promise<{ ready: boolean; error?: string }> {
    try {
      const domain = await renderFetch<RenderCustomDomain>(`/services/${this.serviceId}/custom-domains/${providerReference}`);
      return {
        ready: domain.sslStatus === "active",
        error: domain.sslStatus === "failed" ? "SSL provisioning failed" : undefined,
      };
    } catch (error) {
      if (error instanceof RenderApiError && error.status === 404) {
        return { ready: false, error: "Domain not found on provider" };
      }
      throw error;
    }
  }

  async listDomains(): Promise<RenderCustomDomain[]> {
    return renderFetch<RenderCustomDomain[]>(`/services/${this.serviceId}/custom-domains`);
  }

  async verifyDns(providerReference: string): Promise<void> {
    await renderFetch(`/services/${this.serviceId}/custom-domains/${providerReference}/verify`, {
      method: "POST",
    });
  }
}

export function createRenderProviderAdapter(): RenderHostingProviderAdapter {
  return new RenderHostingProviderAdapter();
}