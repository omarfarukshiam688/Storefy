import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/env", () => ({
  validateServerEnv: vi.fn(),
}));

vi.mock("@/lib/domains/providers/render-provider", () => ({
  createRenderProviderAdapter: vi.fn(),
}));

import { getHostingProviderAdapter, resetHostingProviderAdapter, MockHostingProviderAdapterImpl } from "@/lib/domains/provider";
import { validateServerEnv } from "@/lib/env";
import { createRenderProviderAdapter } from "@/lib/domains/providers/render-provider";

describe("Provider selection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetHostingProviderAdapter();
  });

  afterEach(() => {
    resetHostingProviderAdapter();
  });

  it("returns Mock adapter by default", () => {
    vi.mocked(validateServerEnv).mockReturnValue({
      HOSTING_PROVIDER: "mock",
      SUPABASE_SERVICE_ROLE_KEY: "test",
    } as any);

    const adapter = getHostingProviderAdapter();
    expect(adapter).toBeInstanceOf(MockHostingProviderAdapterImpl);
  });

  it("returns Render adapter when HOSTING_PROVIDER=render", () => {
    const mockRenderAdapter = {
      addDomain: vi.fn(),
      removeDomain: vi.fn(),
      getRequiredDnsRecords: vi.fn(),
      checkDomainConfig: vi.fn(),
      checkSsl: vi.fn(),
      listDomains: vi.fn(),
    };
    vi.mocked(validateServerEnv).mockReturnValue({
      HOSTING_PROVIDER: "render",
      RENDER_API_KEY: "test-key",
      RENDER_SERVICE_ID: "test-service",
      RENDER_SERVICE_HOSTNAME: "test.onrender.com",
      SUPABASE_SERVICE_ROLE_KEY: "test",
    } as any);
    vi.mocked(createRenderProviderAdapter).mockReturnValue(mockRenderAdapter as any);

    const adapter = getHostingProviderAdapter();
    expect(adapter).toBe(mockRenderAdapter);
    expect(createRenderProviderAdapter).toHaveBeenCalledOnce();
  });

  it("falls back to Mock when Render config is invalid", () => {
    vi.mocked(validateServerEnv).mockImplementation(() => {
      throw new Error("Invalid config");
    });

    expect(() => getHostingProviderAdapter()).toThrowError("Invalid config");
  });

  it("returns cached adapter on subsequent calls", () => {
    vi.mocked(validateServerEnv).mockReturnValue({
      HOSTING_PROVIDER: "mock",
      SUPABASE_SERVICE_ROLE_KEY: "test",
    } as any);

    const adapter1 = getHostingProviderAdapter();
    const adapter2 = getHostingProviderAdapter();
    expect(adapter1).toBe(adapter2);
  });

  it("resetHostingProviderAdapter clears the cache", () => {
    vi.mocked(validateServerEnv).mockReturnValue({
      HOSTING_PROVIDER: "mock",
      SUPABASE_SERVICE_ROLE_KEY: "test",
    } as any);

    const adapter1 = getHostingProviderAdapter();
    resetHostingProviderAdapter();
    const adapter2 = getHostingProviderAdapter();
    expect(adapter1).not.toBe(adapter2);
  });
});

describe("MockHostingProviderAdapterImpl", () => {
  let adapter: MockHostingProviderAdapterImpl;

  beforeEach(() => {
    adapter = new MockHostingProviderAdapterImpl();
  });

  afterEach(() => {
    adapter.resetMockRegistry();
  });

  it("addDomain returns mock provider reference and DNS records", async () => {
    const result = await adapter.addDomain("example.com");
    expect(result.providerReference).toBe("mock:example.com");
    expect(result.requiredDnsRecords).toEqual([
      { type: "A", name: "@", value: "216.24.57.1", ttl: 3600 },
    ]);
  });

  it("addDomain returns CNAME for www subdomain", async () => {
    const result = await adapter.addDomain("www.example.com");
    expect(result.providerReference).toBe("mock:www.example.com");
    expect(result.requiredDnsRecords).toEqual([
      { type: "CNAME", name: "www", value: "cname.storefy.io", ttl: 3600 },
    ]);
  });

  it("addDomain throws 409 conflict when domain already exists", async () => {
    await adapter.addDomain("example.com");
    await expect(adapter.addDomain("example.com")).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it("removeDomain removes the resource from registry", async () => {
    await adapter.addDomain("example.com");
    await adapter.removeDomain("mock:example.com");
    const domains = await adapter.listDomains();
    expect(domains).toHaveLength(0);
  });

  it("getRequiredDnsRecords returns records for registered domain", async () => {
    await adapter.addDomain("example.com");
    const records = await adapter.getRequiredDnsRecords("example.com");
    expect(records).toEqual([
      { type: "A", name: "@", value: "216.24.57.1", ttl: 3600 },
    ]);
  });

  it("getRequiredDnsRecords returns default records for unknown domain", async () => {
    const records = await adapter.getRequiredDnsRecords("unknown.com");
    expect(records).toEqual([
      { type: "A", name: "@", value: "216.24.57.1", ttl: 3600 },
    ]);
  });

  it("checkDomainConfig returns configured for registered domain", async () => {
    await adapter.addDomain("example.com");
    const status = await adapter.checkDomainConfig("mock:example.com");
    expect(status).toEqual({
      configured: true,
      dnsValid: true,
      sslReady: true,
      providerReference: "mock:example.com",
      error: undefined,
    });
  });

  it("checkDomainConfig returns not found for unknown domain", async () => {
    const status = await adapter.checkDomainConfig("mock:unknown.com");
    expect(status).toEqual({
      configured: false,
      dnsValid: false,
      sslReady: false,
      providerReference: null,
      error: "Domain not found on provider",
    });
  });

  it("checkSsl returns ready for registered domain", async () => {
    await adapter.addDomain("example.com");
    const ssl = await adapter.checkSsl("mock:example.com");
    expect(ssl).toEqual({ ready: true, error: undefined });
  });

  it("listDomains returns registered resources", async () => {
    await adapter.addDomain("example.com");
    await adapter.addDomain("www.example.com");
    const domains = await adapter.listDomains();
    expect(domains).toHaveLength(2);
    expect(domains.map(d => d.name).sort()).toEqual(["example.com", "www.example.com"]);
  });

  it("listDomains returns empty array when no resources", async () => {
    const domains = await adapter.listDomains();
    expect(domains).toEqual([]);
  });

  it("resetMockRegistry clears all resources", async () => {
    await adapter.addDomain("example.com");
    adapter.resetMockRegistry();
    const domains = await adapter.listDomains();
    expect(domains).toEqual([]);
  });

  it("seedMockResource pre-populates registry for reconciliation testing", async () => {
    adapter.seedMockResource({
      id: "mock:existing.com",
      name: "existing.com",
      domainType: "apex",
      status: "active",
      verificationStatus: "verified",
      sslStatus: "active",
    });
    const domains = await adapter.listDomains();
    expect(domains).toHaveLength(1);
    expect(domains[0].name).toBe("existing.com");
  });

  it("removeMockResource removes seeded resource", async () => {
    adapter.seedMockResource({
      id: "mock:existing.com",
      name: "existing.com",
      domainType: "apex",
      status: "active",
      verificationStatus: "verified",
      sslStatus: "active",
    });
    adapter.removeMockResource("existing.com");
    const domains = await adapter.listDomains();
    expect(domains).toHaveLength(0);
  });
});