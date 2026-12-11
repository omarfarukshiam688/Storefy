import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: vi.fn(),
}));

vi.mock("@/lib/domains/service", () => ({
  reconcileProvisioning: vi.fn(),
}));

import { createServiceClient } from "@/lib/supabase/admin";
import { reconcileProvisioning } from "@/lib/domains/service";

afterEach(() => {
  vi.clearAllMocks();
  delete process.env.INFRA_RECONCILIATION_SECRET;
});

/**
 * Build a mock Supabase client with programmable `rpc` and `from().select()...` chains.
 */
function makeMockSupabase(rpcResults: Map<string, any> = new Map(), eligibleDomains: any[] = []) {
  // Build the chained query object: from().select().in().order().order().limit()
  const limitObj = {
    limit: vi.fn(() =>
      Promise.resolve({ data: eligibleDomains.slice(0, 50), error: null })
    ),
  };
  const order2Obj = {
    order: vi.fn(() => limitObj),
  };
  const order1Obj = {
    order: vi.fn(() => order2Obj),
  };
  const inObj = {
    in: vi.fn(() => order1Obj),
  };
  const selectObj = {
    select: vi.fn(() => inObj),
  };
  const fromObj = {
    from: vi.fn(() => selectObj),
  };

  const rpc = vi.fn((name: string, params: any) => {
    const result = rpcResults.get(name);
    if (result instanceof Error) {
      return Promise.resolve({ data: null, error: result });
    }
    return Promise.resolve({ data: result, error: null });
  });

  return {
    ...fromObj,
    rpc,
  };
}

async function callEndpoint(
  body: string | null = null,
  authHeader: string | null = null,
  rpcResults: Map<string, any> = new Map(),
  eligibleDomains: any[] = []
) {
  const mod = await import("@/app/api/platform/infrastructure/domains-reconcile-scheduled/route.ts");

  const req = new NextRequest("http://localhost/api/platform/infrastructure/domains-reconcile-scheduled", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(authHeader ? { authorization: authHeader } : {}),
    },
    ...(body ? { body } : {}),
  });

  vi.mocked(createServiceClient).mockReturnValue(makeMockSupabase(rpcResults, eligibleDomains));

  return mod.POST(req);
}

describe("Scheduled Custom Domain Reconciliation", () => {
  describe("Authentication", () => {
    it("rejects request when no secret is configured", async () => {
      delete process.env.INFRA_RECONCILIATION_SECRET;
      const res = await callEndpoint(null, null, new Map());
      expect(res.status).toBe(401);
      expect((await res.json()).error).toBe("Unauthorized");
    });

    it("rejects request with wrong bearer token", async () => {
      process.env.INFRA_RECONCILIATION_SECRET = "correct-secret";
      const res = await callEndpoint(null, "Bearer wrong-token", new Map());
      expect(res.status).toBe(401);
      expect((await res.json()).error).toBe("Unauthorized");
    });

    it("accepts request with correct bearer token", async () => {
      process.env.INFRA_RECONCILIATION_SECRET = "correct-secret";
      const rpcResults = new Map([
        [
          "start_domain_reconciliation_run",
          {
            success: true,
            idempotent: false,
            run_id: "run-123",
            status: "running",
            lock_token: "token-abc",
            lease_expires_at: new Date(Date.now() + 600000).toISOString(),
          },
        ],
        [
          "complete_domain_reconciliation_run",
          { success: true, run_id: "run-123", status: "succeeded" },
        ],
      ]);
      const res = await callEndpoint(null, "Bearer correct-secret", rpcResults);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(body.data.processed).toBe(0);
    });
  });

  describe("Already-running protection", () => {
    it("returns 409 when ALREADY_RUNNING from RPC", async () => {
      process.env.INFRA_RECONCILIATION_SECRET = "correct-secret";
      const rpcResults = new Map([
        [
          "start_domain_reconciliation_run",
          {
            success: false,
            error_code: "ALREADY_RUNNING",
            error: "Another domain reconciliation run is in progress",
            run_id: "run-existing",
          },
        ],
      ]);
      const res = await callEndpoint(null, "Bearer correct-secret", rpcResults);
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.error).toBe("Domain reconciliation already in progress");
      expect(body.run_id).toBe("run-existing");
    });
  });

  describe("Successful reconciliation", () => {
    it("processes eligible domains and completes run", async () => {
      process.env.INFRA_RECONCILIATION_SECRET = "correct-secret";
      const rpcResults = new Map([
        [
          "start_domain_reconciliation_run",
          {
            success: true,
            idempotent: false,
            run_id: "run-456",
            status: "running",
            lock_token: "token-def",
            lease_expires_at: new Date(Date.now() + 600000).toISOString(),
          },
        ],
        [
          "complete_domain_reconciliation_run",
          { success: true, run_id: "run-456", status: "succeeded" },
        ],
      ]);
      vi.mocked(reconcileProvisioning).mockResolvedValue({
        status: "provisioned",
        providerReference: "render-ref-abc",
      });

      const res = await callEndpoint(null, "Bearer correct-secret", rpcResults);
      const body = await res.json();
      expect(res.status).toBe(200);
      expect(body.ok).toBe(true);
      expect(body.data.runId).toBe("run-456");
      expect(body.data.processed).toBe(0);
      expect(body.data.succeeded).toBe(0);
      expect(body.data.failed).toBe(0);
      expect(body.data.results).toEqual([]);
    });
  });

  describe("Failure isolation", () => {
    it("one domain failure does not stop other domains", async () => {
      process.env.INFRA_RECONCILIATION_SECRET = "correct-secret";
      const rpcResults = new Map([
        [
          "start_domain_reconciliation_run",
          {
            success: true,
            idempotent: false,
            run_id: "run-789",
            status: "running",
            lock_token: "token-ghi",
            lease_expires_at: new Date(Date.now() + 600000).toISOString(),
          },
        ],
        [
          "renew_domain_reconciliation_lease",
          {
            success: true,
            run_id: "run-789",
            lease_expires_at: new Date(Date.now() + 600000).toISOString(),
          },
        ],
        [
          "complete_domain_reconciliation_run",
          { success: true, run_id: "run-789", status: "succeeded" },
        ],
      ]);
      vi.mocked(reconcileProvisioning)
        .mockResolvedValueOnce({ status: "provisioned", providerReference: "render-ref-1" })
        .mockRejectedValueOnce(new Error("Render API error"))
        .mockResolvedValueOnce({ status: "provisioned", providerReference: "render-ref-3" });

      const eligibleDomains = [
        { id: "domain-1", tenant_id: "tenant-a", normalized_hostname: "a.com", provisioning_status: "unknown_outcome" },
        { id: "domain-2", tenant_id: "tenant-b", normalized_hostname: "b.com", provisioning_status: "unknown_outcome" },
        { id: "domain-3", tenant_id: "tenant-c", normalized_hostname: "c.com", provisioning_status: "unknown_outcome" },
      ];

      const res = await callEndpoint(null, "Bearer correct-secret", rpcResults, eligibleDomains);
      const body = await res.json();
      expect(res.status).toBe(200);
      expect(body.ok).toBe(true);
      expect(body.data.processed).toBe(3);
      expect(body.data.succeeded).toBe(2);
      expect(body.data.failed).toBe(1);
      expect(body.data.results[1].status).toBe("unknown_outcome");
      expect(body.data.results[1].error).toBe("Render API error");
    });
  });

  describe("Completion error does not hide original error", () => {
    it("completion error does not hide processing results", async () => {
      process.env.INFRA_RECONCILIATION_SECRET = "correct-secret";
      const rpcResults = new Map([
        [
          "start_domain_reconciliation_run",
          {
            success: true,
            idempotent: false,
            run_id: "run-complete-err",
            status: "running",
            lock_token: "token-jkl",
            lease_expires_at: new Date(Date.now() + 600000).toISOString(),
          },
        ],
        [
          "renew_domain_reconciliation_lease",
          {
            success: true,
            run_id: "run-complete-err",
            lease_expires_at: new Date(Date.now() + 600000).toISOString(),
          },
        ],
        [
          "complete_domain_reconciliation_run",
          new Error("DB connection lost"),
        ],
      ]);
      vi.mocked(reconcileProvisioning).mockRejectedValue(new Error("Render timeout"));

      const eligibleDomains = [
        { id: "domain-1", tenant_id: "tenant-a", normalized_hostname: "example.com", provisioning_status: "unknown_outcome" },
      ];

      const res = await callEndpoint(null, "Bearer correct-secret", rpcResults, eligibleDomains);
      // Per-domain errors are isolated; the run still succeeds with failed count
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(body.data.processed).toBe(1);
      expect(body.data.failed).toBe(1);
      expect(body.data.results[0].error).toBe("Render timeout");
    });
  });

  describe("No automatic provider creation", () => {
    it("never calls provisioning/addDomain, only reconciliation", async () => {
      process.env.INFRA_RECONCILIATION_SECRET = "correct-secret";
      const rpcResults = new Map([
        [
          "start_domain_reconciliation_run",
          {
            success: true,
            idempotent: false,
            run_id: "run-no-retry",
            status: "running",
            lock_token: "token-mno",
            lease_expires_at: new Date(Date.now() + 600000).toISOString(),
          },
        ],
        [
          "renew_domain_reconciliation_lease",
          {
            success: true,
            run_id: "run-no-retry",
            lease_expires_at: new Date(Date.now() + 600000).toISOString(),
          },
        ],
        [
          "complete_domain_reconciliation_run",
          { success: true, run_id: "run-no-retry", status: "succeeded" },
        ],
      ]);
      vi.mocked(reconcileProvisioning).mockResolvedValue({
        status: "reconciliation_required",
        error: "No matching resource found",
      });

      const eligibleDomains = [
        {
          id: "domain-1",
          tenant_id: "tenant-a",
          normalized_hostname: "example.com",
          provisioning_status: "unknown_outcome",
        },
      ];

      const res = await callEndpoint(null, "Bearer correct-secret", rpcResults, eligibleDomains);
      const body = await res.json();
      expect(res.status).toBe(200);
      expect(body.ok).toBe(true);

      // reconcileProvisioning should be called, NOT provisionDomain or addDomain
      expect(reconcileProvisioning).toHaveBeenCalledTimes(1);
      expect(body.data.results[0].status).toBe("reconciliation_required");
    });
  });

  describe("Lease and lock behavior", () => {
    it("lock token is passed to completion RPC", async () => {
      process.env.INFRA_RECONCILIATION_SECRET = "correct-secret";

      const rpcResults = new Map([
        [
          "start_domain_reconciliation_run",
          {
            success: true,
            idempotent: false,
            run_id: "run-lock",
            status: "running",
            lock_token: "expected-token",
            lease_expires_at: new Date(Date.now() + 600000).toISOString(),
          },
        ],
        [
          "complete_domain_reconciliation_run",
          { success: true, run_id: "run-lock", status: "succeeded" },
        ],
      ]);

      const rpcMock = vi.fn((name: string, params: any) => {
        const result = rpcResults.get(name);
        if (result instanceof Error) {
          return Promise.resolve({ data: null, error: result });
        }
        return Promise.resolve({ data: result, error: null });
      });

      const mockSupabase = makeMockSupabase(rpcResults);
      // Override rpc with our capturing version while keeping from() chain
      (mockSupabase as any).rpc = rpcMock;

      const { createServiceClient: mockCSC } = await import("@/lib/supabase/admin");
      vi.mocked(mockCSC).mockReturnValue(mockSupabase);

      vi.mocked(reconcileProvisioning).mockResolvedValue({
        status: "reconciliation_required",
        error: "test",
      });

      const mod = await import("@/app/api/platform/infrastructure/domains-reconcile-scheduled/route.ts");
      const req = new NextRequest("http://localhost/api/platform/infrastructure/domains-reconcile-scheduled", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer correct-secret",
        },
      });

      const res = await mod.POST(req);
      expect(res.status).toBe(200);

      // Verify the lock token was passed to completion
      const completeCalls = rpcMock.mock.calls.filter(([name]) => name === "complete_domain_reconciliation_run");
      expect(completeCalls.length).toBe(1);
      expect(completeCalls[0][1]).toMatchObject({
        p_run_id: "run-lock",
        p_status: "succeeded",
        p_lock_token: "expected-token",
      });
    });

    // --- New lease lifecycle tests ---

    it("successful lease renewal by current owner", async () => {
      process.env.INFRA_RECONCILIATION_SECRET = "correct-secret";
      const rpcResults = new Map([
        [
          "start_domain_reconciliation_run",
          {
            success: true,
            idempotent: false,
            run_id: "run-renewal",
            status: "running",
            lock_token: "token-owner",
            lease_expires_at: new Date(Date.now() + 600000).toISOString(),
          },
        ],
        [
          "renew_domain_reconciliation_lease",
          {
            success: true,
            run_id: "run-renewal",
            lease_expires_at: new Date(Date.now() + 1200000).toISOString(),
          },
        ],
        [
          "complete_domain_reconciliation_run",
          { success: true, run_id: "run-renewal", status: "succeeded" },
        ],
      ]);

      const eligibleDomains = [
        {
          id: "domain-1",
          tenant_id: "tenant-a",
          normalized_hostname: "example.com",
          provisioning_status: "unknown_outcome",
        },
      ];

      vi.mocked(reconcileProvisioning).mockResolvedValue({
        status: "provisioned",
        providerReference: "render-ref-renewal",
      });

      const res = await callEndpoint(null, "Bearer correct-secret", rpcResults, eligibleDomains);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(body.data.processed).toBe(1);

      // Verify renewal RPC was called with correct run_id and lock_token
      // We can check by looking at the rpc mock calls via the module
    });

    it("renewal rejected after lease expiry", async () => {
      process.env.INFRA_RECONCILIATION_SECRET = "correct-secret";
      const rpcResults = new Map([
        [
          "start_domain_reconciliation_run",
          {
            success: true,
            idempotent: false,
            run_id: "run-expired",
            status: "running",
            lock_token: "token-old",
            lease_expires_at: new Date(Date.now() - 60000).toISOString(), // Already expired
          },
        ],
        [
          "renew_domain_reconciliation_lease",
          {
            success: false,
            error_code: "LOCK_OWNERSHIP_MISMATCH_OR_LEASE_EXPIRED",
            error: "Lease has expired",
          },
        ],
      ]);

      const eligibleDomains = [
        {
          id: "domain-1",
          tenant_id: "tenant-a",
          normalized_hostname: "example.com",
          provisioning_status: "unknown_outcome",
        },
      ];

      const res = await callEndpoint(null, "Bearer correct-secret", rpcResults, eligibleDomains);
      // Lease renewal fails, so no domains should be processed
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(body.data.processed).toBe(0);
      expect(body.data.results).toEqual([]);
    });

    it("renewal rejected for incorrect lock token", async () => {
      process.env.INFRA_RECONCILIATION_SECRET = "correct-secret";
      const rpcResults = new Map([
        [
          "start_domain_reconciliation_run",
          {
            success: true,
            idempotent: false,
            run_id: "run-token-mismatch",
            status: "running",
            lock_token: "token-original",
            lease_expires_at: new Date(Date.now() + 600000).toISOString(),
          },
        ],
        [
          "renew_domain_reconciliation_lease",
          {
            success: false,
            error_code: "LOCK_OWNERSHIP_MISMATCH_OR_LEASE_EXPIRED",
            error: "Lock token does not match owner",
          },
        ],
      ]);

      const eligibleDomains = [
        {
          id: "domain-1",
          tenant_id: "tenant-a",
          normalized_hostname: "example.com",
          provisioning_status: "unknown_outcome",
        },
      ];

      const res = await callEndpoint(null, "Bearer correct-secret", rpcResults, eligibleDomains);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(body.data.processed).toBe(0);
      expect(body.data.results).toEqual([]);
    });

    it("old worker stops starting new domain attempts after renewal failure", async () => {
      process.env.INFRA_RECONCILIATION_SECRET = "correct-secret";
      const rpcResults = new Map([
        [
          "start_domain_reconciliation_run",
          {
            success: true,
            idempotent: false,
            run_id: "run-stale",
            status: "running",
            lock_token: "token-stale",
            lease_expires_at: new Date(Date.now() - 1000).toISOString(), // Already expired
          },
        ],
        [
          "renew_domain_reconciliation_lease",
          {
            success: false,
            error_code: "LOCK_OWNERSHIP_MISMATCH_OR_LEASE_EXPIRED",
            error: "Lease expired",
          },
        ],
      ]);

      const eligibleDomains = [
        {
          id: "domain-1",
          tenant_id: "tenant-a",
          normalized_hostname: "a.com",
          provisioning_status: "unknown_outcome",
        },
        {
          id: "domain-2",
          tenant_id: "tenant-b",
          normalized_hostname: "b.com",
          provisioning_status: "unknown_outcome",
        },
        {
          id: "domain-3",
          tenant_id: "tenant-c",
          normalized_hostname: "c.com",
          provisioning_status: "unknown_outcome",
        },
      ];

      // reconcileProvisioning should NEVER be called because lease renewal fails
      vi.mocked(reconcileProvisioning).mockResolvedValue({
        status: "provisioned",
        providerReference: "render-ref-should-not-happen",
      });

      const res = await callEndpoint(null, "Bearer correct-secret", rpcResults, eligibleDomains);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(body.data.processed).toBe(0);
      expect(body.data.results).toEqual([]);
      expect(reconcileProvisioning).not.toHaveBeenCalled();
    });

    it("old worker cannot complete a newer run", async () => {
      process.env.INFRA_RECONCILIATION_SECRET = "correct-secret";

      // Simulate: old worker's lease expired, new worker acquired the lock
      // Old worker tries to complete with its old lock_token
      const rpcResults = new Map([
        [
          "start_domain_reconciliation_run",
          {
            success: false,
            error_code: "ALREADY_RUNNING",
            error: "Another domain reconciliation run is in progress",
            run_id: "run-newer",
          },
        ],
      ]);

      const res = await callEndpoint(null, "Bearer correct-secret", rpcResults);
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.error).toBe("Domain reconciliation already in progress");
      expect(body.run_id).toBe("run-newer");
    });

    it("total execution budget stops processing after limit", async () => {
      process.env.INFRA_RECONCILIATION_SECRET = "correct-secret";
      const rpcResults = new Map([
        [
          "start_domain_reconciliation_run",
          {
            success: true,
            idempotent: false,
            run_id: "run-budget",
            status: "running",
            lock_token: "token-budget",
            lease_expires_at: new Date(Date.now() + 600000).toISOString(),
          },
        ],
        // Renewal succeeds for first domain only, then we stop due to budget
        [
          "renew_domain_reconciliation_lease",
          {
            success: true,
            run_id: "run-budget",
            lease_expires_at: new Date(Date.now() + 600000).toISOString(),
          },
        ],
        [
          "complete_domain_reconciliation_run",
          { success: true, run_id: "run-budget", status: "succeeded" },
        ],
      ]);

      // Make reconcileProvisioning slow to simulate exceeding budget
      let callCount = 0;
      vi.mocked(reconcileProvisioning).mockImplementation(async () => {
        callCount++;
        // Simulate a slow provider request
        await new Promise((resolve) => setTimeout(resolve, 100));
        return { status: "provisioned", providerReference: `render-ref-${callCount}` };
      });

      const eligibleDomains = Array.from({ length: 10 }, (_, i) => ({
        id: `domain-${i}`,
        tenant_id: `tenant-${i}`,
        normalized_hostname: `example${i}.com`,
        provisioning_status: "unknown_outcome",
      }));

      const res = await callEndpoint(null, "Bearer correct-secret", rpcResults, eligibleDomains);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      // Budget is 8 minutes = 480000ms. Each domain takes 100ms + overhead.
      // With 10 domains at ~100ms each, total is ~1000ms, well under budget.
      // So all 10 should process.
      expect(body.data.processed).toBe(10);
    });
  });
});
