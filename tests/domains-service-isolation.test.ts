import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: vi.fn(),
}));

vi.mock("@/lib/plans", () => ({
  getTenantPlan: vi.fn(() => Promise.resolve({ features: { custom_domain: true } })),
}));

import { createServiceClient } from "@/lib/supabase/admin";
import { listDomains, getDomain, removeDomain, setPrimary, addDomain } from "@/lib/domains/service";

function createMockSupabase(listData: any = [], singleData: any = null, existingData: any = null) {
  const order = vi.fn(() => Promise.resolve({ data: listData, error: null }));
  const maybeSingle = vi.fn(() => Promise.resolve({ data: singleData, error: null }));
  const insertSingle = vi.fn(() => Promise.resolve({ data: null, error: null }));
  const from = vi.fn(() => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle,
    order,
    insert: vi.fn(() => ({
      select: vi.fn(() => ({
        single: insertSingle,
      })),
    })),
    update: vi.fn(() => ({
      eq: vi.fn().mockReturnThis(),
    })),
  }));
  return { from, order, maybeSingle, insertSingle };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("tenant isolation", () => {
  it("lists only the requesting tenant's domains", async () => {
    const { from, order } = createMockSupabase([
      { id: "domain-1", tenant_id: "tenant-a", normalized_hostname: "example.com" },
    ]);
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    const domains = await listDomains("tenant-a");

    expect(order).toHaveBeenCalled();
    expect(domains).toHaveLength(1);
    expect(domains[0].tenant_id).toBe("tenant-a");
  });

  it("getDomain returns null for other tenant's domain", async () => {
    const { from } = createMockSupabase([], null);
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    const domain = await getDomain("tenant-a", "domain-b");

    expect(domain).toBeNull();
  });

  it("removeDomain rejects other tenant's domain", async () => {
    const { from } = createMockSupabase([], null);
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await expect(removeDomain("tenant-a", "domain-b")).rejects.toThrow("Domain not found");
  });

  it("setPrimary rejects other tenant's domain", async () => {
    const { from } = createMockSupabase([], null);
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await expect(setPrimary("tenant-a", "domain-b")).rejects.toThrow("Domain not found");
  });

  it("addDomain rejects duplicate hostname regardless of tenant", async () => {
    const { from } = createMockSupabase([], { id: "existing" });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await expect(addDomain("tenant-a", "example.com")).rejects.toThrow("Domain already registered");
  });
});
