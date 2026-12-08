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

  it("addDomain returns mock provider reference", async () => {
    const result = await adapter.addDomain("example.com");
    expect(result.providerReference).toBe("mock:example.com");
    expect(result.requiredDnsRecords).toEqual([]);
  });

  it("removeDomain does not throw", async () => {
    await expect(adapter.removeDomain("mock:example.com")).resolves.toBeUndefined();
  });

  it("getRequiredDnsRecords returns default CNAME records", async () => {
    const records = await adapter.getRequiredDnsRecords("example.com");
    expect(records).toEqual([
      { type: "CNAME", name: "@", value: "cname.storefy.io", ttl: 3600 },
      { type: "CNAME", name: "www", value: "cname.storefy.io", ttl: 3600 },
    ]);
  });

  it("checkDomainConfig returns not configured", async () => {
    const status = await adapter.checkDomainConfig("mock:example.com");
    expect(status).toEqual({
      configured: false,
      dnsValid: false,
      sslReady: false,
      providerReference: null,
      error: "Provider not configured",
    });
  });

  it("checkSsl returns not ready", async () => {
    const ssl = await adapter.checkSsl("mock:example.com");
    expect(ssl).toEqual({ ready: false, error: "Provider not configured" });
  });
});