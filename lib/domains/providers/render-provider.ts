import type { DnsRecord, ProviderDomainStatus } from "../types";
import type { HostingProviderAdapter } from "../provider";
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

/**
 * Provider error categories for structured error handling.
 * - definitive: Provider confirms no resource was created (safe to retry).
 * - conflict: Resource may already exist (requires reconciliation).
 * - unknown: Uncertain outcome (timeout, 5xx, network, malformed success).
 */
export type ProviderErrorCategory = "definitive" | "conflict" | "unknown";

export interface ProviderErrorInfo {
  category: ProviderErrorCategory;
  statusCode: number | null;
  message: string;
  providerResponseCode?: string;
}

/**
 * Structured provider error with classification for safe retry decisions.
 * Never includes secrets, API keys, or authorization headers.
 */
export class ProviderError extends Error {
  readonly category: ProviderErrorCategory;
  readonly statusCode: number | null;
  readonly providerResponseCode?: string;

  constructor(info: ProviderErrorInfo) {
    super(info.message);
    this.name = "ProviderError";
    this.category = info.category;
    this.statusCode = info.statusCode;
    this.providerResponseCode = info.providerResponseCode;
  }

  static fromRenderResponse(status: number, message: string, code?: string): ProviderError {
    const category = classifyRenderStatus(status);
    return new ProviderError({
      category,
      statusCode: status,
      message,
      providerResponseCode: code,
    });
  }

  static fromUnknown(message: string): ProviderError {
    return new ProviderError({
      category: "unknown",
      statusCode: null,
      message,
    });
  }

  static fromTimeout(message = "Provider request timeout"): ProviderError {
    return new ProviderError({
      category: "unknown",
      statusCode: 408,
      message,
    });
  }

  static fromNetwork(message: string): ProviderError {
    return new ProviderError({
      category: "unknown",
      statusCode: null,
      message,
    });
  }

  isDefinitive(): boolean {
    return this.category === "definitive";
  }

  isConflict(): boolean {
    return this.category === "conflict";
  }

  isUnknown(): boolean {
    return this.category === "unknown";
  }
}

/**
 * Classify Render HTTP status into error categories.
 * Conservative defaults: WITHOUT authoritative Render API documentation confirming
 * that a specific status guarantees no resource was created, ALL statuses are
 * classified as "unknown" (requiring reconciliation) or "conflict" (resource may exist).
 * 
 * General REST conventions are NOT sufficient for safety.
 * If Render API documentation becomes available, update with authoritative guarantees.
 * 
 * Current conservative classification:
 * - 400, 401, 403, 404: unknown (cannot prove no resource created)
 * - 409, 422: conflict (resource may already exist)
 * - 429: unknown (rate limited, resource may have been created)
 * - 408, 5xx: unknown (uncertain outcome)
 */
function classifyRenderStatus(status: number): ProviderErrorCategory {
  switch (status) {
    case 400: // Bad Request - cannot guarantee no resource created without provider docs
    case 401: // Unauthorized - cannot guarantee no resource created without provider docs
    case 403: // Forbidden - cannot guarantee no resource created without provider docs
    case 404: // Not Found - cannot guarantee no resource created without provider docs
      return "unknown";
    case 409: // Conflict - resource may already exist
      return "conflict";
    case 422: // Unprocessable Entity - may be "already exists" or validation
      return "conflict";
    case 429: // Too Many Requests - rate limited, resource may have been created
    case 408: // Request Timeout - uncertain outcome
    case 500: // Internal Server Error
    case 502: // Bad Gateway
    case 503: // Service Unavailable
    case 504: // Gateway Timeout
      return "unknown";
    default:
      return "unknown";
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
      let providerCode: string | undefined;
      try {
        const errorData = await response.json() as RenderErrorResponse;
        errorMessage = errorData.message || errorMessage;
        providerCode = errorData.code;
      } catch {
        // Ignore JSON parse errors, use default error message
      }
      throw ProviderError.fromRenderResponse(response.status, errorMessage, providerCode);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return await response.json() as T;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw ProviderError.fromTimeout();
    }
    if (error instanceof ProviderError) {
      throw error;
    }
    throw ProviderError.fromNetwork(error instanceof Error ? error.message : "Unknown error");
  } finally {
    clearTimeout(timeoutId);
  }
}

export class RenderHostingProviderAdapter implements HostingProviderAdapter {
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
      if (error instanceof ProviderError && error.statusCode === 404) {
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
      if (error instanceof ProviderError && error.statusCode === 404) {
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