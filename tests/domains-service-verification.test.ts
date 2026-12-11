import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: vi.fn(),
}));

vi.mock("node:dns/promises", () => ({
  resolveTxt: vi.fn(),
}));

import { createServiceClient } from "@/lib/supabase/admin";
import { verifyOwnership, rotateChallenge, hashChallenge } from "@/lib/domains/service";
import * as dns from "node:dns/promises";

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
});

describe("hashChallenge", () => {
  it("produces consistent SHA-256 hash for same input", async () => {
    const hash1 = await hashChallenge("test-challenge");
    const hash2 = await hashChallenge("test-challenge");
    expect(hash1).toBe(hash2);
    expect(hash1).toHaveLength(64);
  });

  it("produces different hashes for different inputs", async () => {
    const hash1 = await hashChallenge("challenge-1");
    const hash2 = await hashChallenge("challenge-2");
    expect(hash1).not.toBe(hash2);
  });
});

describe("verifyOwnership", () => {
  const baseDomain = {
    id: "domain-1",
    tenant_id: "tenant-a",
    normalized_hostname: "example.com",
    ownership_status: "pending",
    verification_token_hash: "92f5b5d545ebb9d9143042885e011e8503a04b1fc3cca021a25ab1c754dd64b3",
    verification_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  };

  it("verifies ownership when TXT challenge matches", async () => {
    const { from } = createMockSupabase({ ...baseDomain });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);
    vi.mocked(dns.resolveTxt).mockResolvedValue([["matching-challenge"]]);

    const result = await verifyOwnership("tenant-a", "domain-1");

    expect(result.status).toBe("verified");
  });

  it("remains pending when TXT challenge does not match", async () => {
    const { from } = createMockSupabase({ ...baseDomain, verification_token_hash: "abc123" });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);
    vi.mocked(dns.resolveTxt).mockResolvedValue([["wrong-challenge"]]);

    const result = await verifyOwnership("tenant-a", "domain-1");

    expect(result.status).toBe("pending");
  });

  it("remains pending when TXT record is missing", async () => {
    const { from } = createMockSupabase({ ...baseDomain, verification_token_hash: "abc123" });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);
    vi.mocked(dns.resolveTxt).mockRejectedValue(new Error("Not found"));

    const result = await verifyOwnership("tenant-a", "domain-1");

    expect(result.status).toBe("pending");
  });

  it("returns expired when challenge has expired", async () => {
    const { from } = createMockSupabase({
      ...baseDomain,
      verification_expires_at: new Date(Date.now() - 86400000).toISOString(),
    });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    const result = await verifyOwnership("tenant-a", "domain-1");

    expect(result.status).toBe("expired");
  });

  it("clears hash on expiration", async () => {
    const { from, updateMock } = createMockSupabase({
      ...baseDomain,
      verification_expires_at: new Date(Date.now() - 86400000).toISOString(),
    });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await verifyOwnership("tenant-a", "domain-1");

    const updateCall = updateMock.mock.calls[0];
    expect(updateCall).toBeDefined();
    expect(updateCall[0].verification_token_hash).toBeNull();
  });

  it("clears hash on successful verification", async () => {
    const { from, updateMock } = createMockSupabase({ ...baseDomain });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);
    vi.mocked(dns.resolveTxt).mockResolvedValue([["matching-challenge"]]);

    await verifyOwnership("tenant-a", "domain-1");

    const updateCall = updateMock.mock.calls[0];
    expect(updateCall).toBeDefined();
    expect(updateCall[0].verification_token_hash).toBeNull();
    expect(updateCall[0].ownership_status).toBe("verified");
  });

  it("short-circuits for already-verified domain", async () => {
    const { from, updateMock } = createMockSupabase({
      ...baseDomain,
      ownership_status: "verified",
      verification_token_hash: null,
    });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    const result = await verifyOwnership("tenant-a", "domain-1");

    expect(result.status).toBe("verified");
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("handles DNS timeout safely", async () => {
    const { from } = createMockSupabase({ ...baseDomain });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);
    vi.mocked(dns.resolveTxt).mockRejectedValue(new Error("timeout"));

    const result = await verifyOwnership("tenant-a", "domain-1");

    expect(result.status).toBe("pending");
  });
});

describe("rotateChallenge", () => {
  it("rotates challenge for pending domain", async () => {
    const { from, updateMock } = createMockSupabase({
      id: "domain-1",
      tenant_id: "tenant-a",
      ownership_status: "pending",
      removed_at: null,
    });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    const result = await rotateChallenge("tenant-a", "domain-1");

    expect(result.verificationChallenge).toBeDefined();
    expect(result.expiresAt).toBeDefined();
    const updateCall = updateMock.mock.calls[0];
    expect(updateCall[0].verification_token_hash).toBeDefined();
    expect(updateCall[0].ownership_status).toBe("pending");
  });

  it("throws for already verified domain", async () => {
    const { from } = createMockSupabase({
      id: "domain-1",
      tenant_id: "tenant-a",
      ownership_status: "verified",
      removed_at: null,
    });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await expect(rotateChallenge("tenant-a", "domain-1")).rejects.toThrow("Already verified");
  });

  it("throws for removed domain", async () => {
    const { from } = createMockSupabase({
      id: "domain-1",
      tenant_id: "tenant-a",
      ownership_status: "pending",
      removed_at: new Date().toISOString(),
    });
    vi.mocked(createServiceClient).mockReturnValue({ from } as any);

    await expect(rotateChallenge("tenant-a", "domain-1")).rejects.toThrow("Removed domain");
  });
});
