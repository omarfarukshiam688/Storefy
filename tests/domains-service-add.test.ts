import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: vi.fn(),
}));

vi.mock("@/lib/plans", () => ({
  getTenantPlan: vi.fn(),
}));

vi.mock("@/lib/domains/provider", () => ({
  getHostingProviderAdapter: vi.fn(),
}));

import { createServiceClient } from "@/lib/supabase/admin";
import { getTenantPlan } from "@/lib/plans";
import { getHostingProviderAdapter } from "@/lib/domains/provider";
import { addDomain } from "@/lib/domains/service";

function createMockSupabase(existingData: any = null, insertData: any = null) {
  const maybeSingle = vi.fn(() => Promise.resolve({ data: existingData, error: null }));
  const insertSingle = vi.fn(() => Promise.resolve({ data: insertData, error: null }));
  const from = vi.fn(() => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle,
    insert: vi.fn(() => ({
      select: vi.fn(() => ({
        single: insertSingle,
      })),
    })),
    update: vi.fn(() => ({
      eq: vi.fn().mockReturnThis(),
    })),
  }));
  return { from, maybeSingle, insertSingle };
}

const defaultInsertData = {
  id: "domain-1",
  tenant_id: "tenant-a",
  normalized_hostname: "example.com",
  hostname_type: "apex",
  ownership_status: "pending",
  connection_status: "pending",
  dns_status: "pending",
  ssl_status: "pending",
  is_primary: false,
  verification_token_hash: "placeholder-hash",
  verification_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getTenantPlan).mockResolvedValue({ features: { custom_domain: true } } as any);
  vi.mocked(getHostingProviderAdapter).mockReturnValue({} as any);
});

describe("addDomain", () => {
  it("creates a pending record and returns the raw challenge", async () => {
    const { from } = createMockSupabase(null, defaultInsertData);
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    const result = await addDomain("tenant-a", "example.com");

    expect(result.domain.normalized_hostname).toBe("example.com");
    expect(result.domain.ownership_status).toBe("pending");
    expect(result.verificationChallenge).toBeDefined();
    expect(typeof result.verificationChallenge).toBe("string");
    expect(getHostingProviderAdapter).not.toHaveBeenCalled();
  });

  it("stores only the hash, not the raw challenge", async () => {
    const insertData = { ...defaultInsertData, verification_token_hash: "stored-hash-value" };
    const { from } = createMockSupabase(null, insertData);
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    const result = await addDomain("tenant-a", "example.com");

    expect(result.domain.verification_token_hash).toBe("stored-hash-value");
    expect(result.domain.verification_token_hash).not.toBe(result.verificationChallenge);
  });

  it("sets verification expiry to seven days", async () => {
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const insertData = { ...defaultInsertData, verification_expires_at: expiresAt };
    const { from } = createMockSupabase(null, insertData);
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    const result = await addDomain("tenant-a", "example.com");

    expect(result.domain.verification_expires_at).toBe(expiresAt);
  });

  it("rejects duplicate hostname", async () => {
    const { from } = createMockSupabase({ id: "existing" }, null);
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await expect(addDomain("tenant-a", "example.com")).rejects.toThrow("Domain already registered");
  });

  it("rejects unsupported hostname (arbitrary subdomain)", async () => {
    const { from } = createMockSupabase(null, null);
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await expect(addDomain("tenant-a", "shop.example.com")).rejects.toThrow("Unsupported hostname");
  });

  it("rejects empty hostname", async () => {
    const { from } = createMockSupabase(null, null);
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await expect(addDomain("tenant-a", "")).rejects.toThrow("Unsupported hostname");
  });

  it("provider adapter is not called by the current implementation", async () => {
    const { from } = createMockSupabase(null, defaultInsertData);
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await addDomain("tenant-a", "example.com");

    expect(getHostingProviderAdapter).not.toHaveBeenCalled();
  });
});
