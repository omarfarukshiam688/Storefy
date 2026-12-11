import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: vi.fn(),
}));

vi.mock("@/lib/domains/provider", () => ({
  getHostingProviderAdapter: vi.fn(),
}));

import { createServiceClient } from "@/lib/supabase/admin";
import { getHostingProviderAdapter } from "@/lib/domains/provider";
import { removeDomain } from "@/lib/domains/service";

function createMockSupabase(domainData: any) {
  const maybeSingle = vi.fn(() => Promise.resolve({ data: domainData, error: null }));
  const updateMock = vi.fn((data: any) => ({
    eq: vi.fn(() => Promise.resolve({ data, error: null })),
  }));
  const from = vi.fn(() => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle,
    update: updateMock,
  }));
  return { from, maybeSingle, updateMock };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(createServiceClient).mockReturnValue({ from: vi.fn() } as any);
  vi.mocked(getHostingProviderAdapter).mockReturnValue({
    removeDomain: vi.fn(() => Promise.resolve()),
  } as any);
});

describe("removeDomain", () => {
  const baseDomain = {
    id: "domain-1",
    tenant_id: "tenant-a",
    provider_reference: "render-domain-123",
  };

  it("soft-deletes the record on successful provider removal", async () => {
    const { from, updateMock } = createMockSupabase({ ...baseDomain });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    const result = await removeDomain("tenant-a", "domain-1");

    expect(result.status).toBe("removed");
    const updateCall = updateMock.mock.calls[0];
    expect(updateCall[0].connection_status).toBe("removed");
    expect(updateCall[0].removed_at).toBeDefined();
  });

  it("retains the database record (no hard deletion)", async () => {
    const { from } = createMockSupabase({ ...baseDomain });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await removeDomain("tenant-a", "domain-1");

    expect(from).toHaveBeenCalled();
    const selectCall = from.mock.calls[0];
    expect(selectCall[0]).toBe("tenant_domains");
  });

  it("keeps provider_reference in DB on successful removal", async () => {
    const { from, updateMock } = createMockSupabase({ ...baseDomain });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    const result = await removeDomain("tenant-a", "domain-1");

    expect(result.status).toBe("removed");
    // Return value clears provider_reference on success
    expect(result.provider_reference).toBeNull();
    // DB update does not touch provider_reference
    const updateCall = updateMock.mock.calls[0];
    expect(updateCall[0].provider_reference).toBeUndefined();
  });

  it("returns pending state when provider removal fails", async () => {
    const { from, updateMock } = createMockSupabase({ ...baseDomain });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);
    vi.mocked(getHostingProviderAdapter).mockReturnValue({
      removeDomain: vi.fn(() => Promise.reject(new Error("Render removal failed"))),
    } as any);

    const result = await removeDomain("tenant-a", "domain-1");

    expect(result.status).toBe("pending");
    expect(result.provider_reference).toBe("render-domain-123");
    const updateCall = updateMock.mock.calls[0];
    expect(updateCall[0].connection_status).toBe("pending");
    expect(updateCall[0].dns_status).toBe("invalid");
    expect(updateCall[0].ssl_status).toBe("failed");
  });

  it("soft-deletes when no provider reference exists", async () => {
    const { from, updateMock } = createMockSupabase({ ...baseDomain, provider_reference: null });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    const result = await removeDomain("tenant-a", "domain-1");

    expect(result.status).toBe("removed");
    const updateCall = updateMock.mock.calls[0];
    expect(updateCall[0].connection_status).toBe("removed");
    expect(updateCall[0].removed_at).toBeDefined();
  });

  it("does not clear is_primary on removal", async () => {
    const { from, updateMock } = createMockSupabase({ ...baseDomain, is_primary: true });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await removeDomain("tenant-a", "domain-1");

    const updateCall = updateMock.mock.calls[0];
    expect(updateCall[0].is_primary).toBeUndefined();
  });

  it("throws for non-existent domain", async () => {
    const { from } = createMockSupabase(null);
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await expect(removeDomain("tenant-a", "domain-1")).rejects.toThrow("Domain not found");
  });
});
