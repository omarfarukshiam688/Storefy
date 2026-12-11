import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: vi.fn(),
}));

vi.mock("@/lib/plans", () => ({
  getTenantPlan: vi.fn(),
}));

import { createServiceClient } from "@/lib/supabase/admin";
import { getTenantPlan } from "@/lib/plans";
import { setPrimary } from "@/lib/domains/service";

function createMockSupabase(domainData: any) {
  const maybeSingle = vi.fn(() => Promise.resolve({ data: domainData, error: null }));
  const rpc = vi.fn(() => Promise.resolve({ error: null }));
  const from = vi.fn(() => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle,
  }));
  return { from, maybeSingle, rpc };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getTenantPlan).mockResolvedValue({ features: { custom_domain: true } } as any);
});

describe("setPrimary", () => {
  const validDomain = {
    id: "domain-1",
    tenant_id: "tenant-a",
    ownership_status: "verified",
    connection_status: "connected",
    dns_status: "valid",
    ssl_status: "ready",
    removed_at: null,
  };

  it("calls set_primary_domain RPC for valid domain", async () => {
    const { from, rpc } = createMockSupabase({ ...validDomain });
    const supabase = { from, rpc } as any;
    vi.mocked(createServiceClient).mockReturnValue(supabase);

    await setPrimary("tenant-a", "domain-1");

    expect(rpc).toHaveBeenCalledWith("set_primary_domain", {
      p_tenant_id: "tenant-a",
      p_domain_id: "domain-1",
    });
  });

  it("throws for unverified domain", async () => {
    const { from } = createMockSupabase({ ...validDomain, ownership_status: "pending" });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await expect(setPrimary("tenant-a", "domain-1")).rejects.toThrow("Domain not verified");
  });

  it("throws for not-connected domain", async () => {
    const { from } = createMockSupabase({ ...validDomain, connection_status: "pending" });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await expect(setPrimary("tenant-a", "domain-1")).rejects.toThrow("Domain not connected");
  });

  it("throws for invalid DNS domain", async () => {
    const { from } = createMockSupabase({ ...validDomain, dns_status: "invalid" });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await expect(setPrimary("tenant-a", "domain-1")).rejects.toThrow("DNS not valid");
  });

  it("throws for not-ready SSL domain", async () => {
    const { from } = createMockSupabase({ ...validDomain, ssl_status: "failed" });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await expect(setPrimary("tenant-a", "domain-1")).rejects.toThrow("SSL not ready");
  });

  it("throws for removed domain", async () => {
    const { from } = createMockSupabase({ ...validDomain, removed_at: new Date().toISOString() });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await expect(setPrimary("tenant-a", "domain-1")).rejects.toThrow("Removed domain cannot be primary");
  });

  it("throws for wrong tenant (domain not found)", async () => {
    const { from } = createMockSupabase(null);
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await expect(setPrimary("tenant-a", "domain-b")).rejects.toThrow("Domain not found");
  });

  it("handles RPC errors correctly", async () => {
    const { from, rpc } = createMockSupabase({ ...validDomain });
    const supabase = { from, rpc: vi.fn(() => Promise.resolve({ error: new Error("RPC failed") })) } as any;
    vi.mocked(createServiceClient).mockReturnValue(supabase);

    await expect(setPrimary("tenant-a", "domain-1")).rejects.toThrow("RPC failed");
  });
});
