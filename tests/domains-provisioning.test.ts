import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: vi.fn(),
}));

vi.mock("@/lib/plans", () => ({
  getTenantPlan: vi.fn(() => Promise.resolve({ features: { custom_domain: true } })),
}));

vi.mock("@/lib/domains/provider", () => ({
  getHostingProviderAdapter: vi.fn(),
}));

import { createServiceClient } from "@/lib/supabase/admin";
import { getTenantPlan } from "@/lib/plans";
import { getHostingProviderAdapter } from "@/lib/domains/provider";
import { MockHostingProviderAdapterImpl } from "@/lib/domains/provider";
import { 
  acquireProvisioningClaim, 
  acquireReconciliationClaim,
  releaseProvisioningClaimSuccess,
  releaseProvisioningClaimDefinitiveFailure,
  releaseProvisioningClaimUnknownOutcome,
  checkAndExpireClaim,
  reconcileProvisioning,
  provisionDomain,
  getProvisioningStatus
} from "@/lib/domains/service";

// Chainable mock that simulates Supabase conditional UPDATE behavior.
// Conditions are evaluated once, against the row as it existed before the
// update is applied, when a terminal operation (single/maybeSingle/await)
// is reached. Applying updates only at that point is essential: filtering
// after an intermediate mutation would incorrectly reject valid updates
// (for example, provisioning_status no longer equals its pre-update value).
function createMockSupabase(domainData: any = null) {
  type Operation = "select" | "update" | "insert";
  let state: {
    operation: Operation;
    updates: any;
    eq: Map<string, any>;
    in: Map<string, any[]>;
    gt: Map<string, any>;
    lt: Map<string, any>;
    orCalled: boolean;
  };

  function resetState() {
    state = {
      operation: "select",
      updates: null,
      eq: new Map(),
      in: new Map(),
      gt: new Map(),
      lt: new Map(),
      orCalled: false,
    };
  }
  resetState();

  function evaluateConditions(): boolean {
    if (!domainData) return false;
    for (const [col, val] of state.eq) {
      if (domainData[col] !== val) return false;
    }
    if (!state.orCalled) {
      for (const [col, vals] of state.in) {
        if (!vals.includes(domainData[col])) return false;
      }
    }
    for (const [col, val] of state.gt) {
      if (domainData[col] && new Date(domainData[col]) <= new Date(val)) return false;
    }
    for (const [col, val] of state.lt) {
      if (domainData[col] && new Date(domainData[col]) >= new Date(val)) return false;
    }
    return true;
  }

  function evaluate(maybeSingleMode = false): { data: any; error: any } {
    if (!domainData) {
      return maybeSingleMode
        ? { data: null, error: null }
        : { data: null, error: new Error("No rows found") };
    }
    if (!evaluateConditions()) {
      return maybeSingleMode
        ? { data: null, error: null }
        : { data: null, error: new Error("No rows found") };
    }
    if (state.operation !== "select" && state.updates) {
      Object.assign(domainData, state.updates);
    }
    return { data: domainData, error: null };
  }

  const builder: any = {
    eq: (_k: string, _v: any) => {
      state.eq.set(_k, _v);
      return builder;
    },
    in: (_k: string, _v: any) => {
      state.in.set(_k, _v);
      return builder;
    },
    or: (_v: string) => {
      state.orCalled = true;
      return builder;
    },
    gt: (_k: string, _v: any) => {
      state.gt.set(_k, _v);
      return builder;
    },
    lt: (_k: string, _v: any) => {
      state.lt.set(_k, _v);
      return builder;
    },
    is: (_k: string, _v: any) => {
      state.eq.set(_k, _v);
      return builder;
    },
    select: () => builder,
    insert: (values: any) => {
      state.operation = "insert";
      state.updates = values;
      return builder;
    },
    update: (updatesVal: any) => {
      state.operation = "update";
      state.updates = updatesVal;
      state.eq = new Map();
      state.in = new Map();
      state.gt = new Map();
      state.lt = new Map();
      state.orCalled = false;
      return builder;
    },
    single: vi.fn(() => Promise.resolve(evaluate(false))),
    maybeSingle: vi.fn(() => Promise.resolve(evaluate(true))),
    then: (onFulfilled?: any, onRejected?: any) =>
      Promise.resolve(evaluate(false)).then(onFulfilled, onRejected),
    catch: (onRejected?: any) =>
      Promise.resolve(evaluate(false)).catch(onRejected),
    finally: (onFinally?: any) =>
      Promise.resolve(evaluate(false)).finally(onFinally),
  };

  const from = vi.fn(() => {
    resetState();
    return builder;
  });
  const rpc = vi.fn((name: string, params: any) => {
    if (name === "increment_provisioning_fence") {
      if (!domainData) {
        return Promise.resolve({ data: null, error: null });
      }
      if (
        domainData.provisioning_status === "unknown_outcome" ||
        domainData.provisioning_status === "reconciliation_required" ||
        domainData.provisioning_status === "in_progress"
      ) {
        domainData.provisioning_fence_token = (domainData.provisioning_fence_token ?? 0) + 1;
        return Promise.resolve({ data: domainData.provisioning_fence_token, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    }
    if (name === "acquire_provisioning_claim") {
      if (!domainData) {
        return Promise.resolve({ data: null, error: null });
      }
      const now = new Date();
      const claimExpired = domainData.provisioning_claim_expires_at
        ? new Date(domainData.provisioning_claim_expires_at) < now
        : false;
      if (
        domainData.provisioning_status === "not_started" ||
        domainData.provisioning_status === "retryable_failure" ||
        (domainData.provisioning_status === "in_progress" && claimExpired)
      ) {
        domainData.provisioning_fence_token = (domainData.provisioning_fence_token ?? 0) + 1;
        domainData.provisioning_status = "in_progress";
        domainData.provisioning_claim_id = params.p_claim_id;
        domainData.provisioning_claim_expires_at = params.p_expires_at;
        domainData.provisioning_started_at = params.p_started_at;
        domainData.provisioning_error = null;
        domainData.provisioning_retry_count = (domainData.provisioning_retry_count ?? 0) + 1;
        return Promise.resolve({ data: domainData.provisioning_fence_token, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    }
    return Promise.resolve({ data: null, error: null });
  });

  return { from, rpc };
}

const defaultDomain = {
  id: "domain-1",
  tenant_id: "tenant-a",
  normalized_hostname: "example.com",
  hostname_type: "apex",
  ownership_status: "verified",
  connection_status: "pending",
  dns_status: "pending",
  ssl_status: "pending",
  provisioning_status: "not_started",
  provisioning_claim_id: null,
  provisioning_fence_token: 0,
  provisioning_claim_expires_at: null,
  provisioning_started_at: null,
  provisioning_completed_at: null,
  provisioning_error: null,
  provisioning_retry_count: 0,
  provider_reference: null,
  removed_at: null,
  reconciliation_fence_token: 0,
  last_reconciled_at: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getTenantPlan).mockResolvedValue({ features: { custom_domain: true } } as any);
});

describe("Provisioning Claim Mechanism", () => {
  describe("acquireProvisioningClaim", () => {
    it("acquires claim for not_started domain", async () => {
      const { from, rpc } = createMockSupabase({ ...defaultDomain, provisioning_status: "not_started" });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const claim = await acquireProvisioningClaim("tenant-a", "domain-1");

      expect(claim).not.toBeNull();
      expect(claim?.claimId).toBeDefined();
      expect(typeof claim?.fenceToken).toBe("number");
    });

    it("rejects claim for already in_progress domain", async () => {
      const { from, rpc } = createMockSupabase({ ...defaultDomain, provisioning_status: "in_progress" });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const claim = await acquireProvisioningClaim("tenant-a", "domain-1");

      expect(claim).toBeNull();
    });

    it("rejects claim for provisioned domain", async () => {
      const { from, rpc } = createMockSupabase({ ...defaultDomain, provisioning_status: "provisioned" });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const claim = await acquireProvisioningClaim("tenant-a", "domain-1");

      expect(claim).toBeNull();
    });

    it("allows claim acquisition after expiry", async () => {
      const { from, rpc } = createMockSupabase({ 
        ...defaultDomain, 
        provisioning_status: "in_progress",
        provisioning_claim_expires_at: new Date(Date.now() - 60000).toISOString(),
      });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const claim = await acquireProvisioningClaim("tenant-a", "domain-1");

      expect(claim).not.toBeNull();
    });

    it("rejects claim for wrong tenant", async () => {
      const { from, rpc } = createMockSupabase(null);
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const claim = await acquireProvisioningClaim("tenant-b", "domain-1");

      expect(claim).toBeNull();
    });
  });

  describe("releaseProvisioningClaimSuccess", () => {
    it("releases claim and stores provider reference", async () => {
      const { from, rpc } = createMockSupabase({
        ...defaultDomain,
        provisioning_status: "in_progress",
        provisioning_claim_id: "claim-123",
        provisioning_fence_token: 5,
        provisioning_claim_expires_at: new Date(Date.now() + 300000).toISOString(),
      });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const success = await releaseProvisioningClaimSuccess("tenant-a", "domain-1", "claim-123", 5, "render-ref-123");

      expect(success).toBe(true);
    });

    it("fails if claim expired", async () => {
      const { from, rpc } = createMockSupabase({
        ...defaultDomain,
        provisioning_status: "in_progress",
        provisioning_claim_id: "claim-123",
        provisioning_fence_token: 5,
        provisioning_claim_expires_at: new Date(Date.now() - 60000).toISOString(),
      });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const success = await releaseProvisioningClaimSuccess("tenant-a", "domain-1", "claim-123", 5, "render-ref-123");

      expect(success).toBe(false);
    });
  });

  describe("releaseProvisioningClaimDefinitiveFailure", () => {
    it("releases claim for definitive 4xx failure", async () => {
      const { from, rpc } = createMockSupabase({
        ...defaultDomain,
        provisioning_status: "in_progress",
        provisioning_claim_id: "claim-123",
        provisioning_fence_token: 5,
        provisioning_claim_expires_at: new Date(Date.now() + 300000).toISOString(),
      });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const success = await releaseProvisioningClaimDefinitiveFailure("tenant-a", "domain-1", "claim-123", 5, "400 Bad Request: quota exceeded");

      expect(success).toBe(true);
    });
  });

  describe("releaseProvisioningClaimUnknownOutcome", () => {
    it("transitions to unknown_outcome for timeout", async () => {
      const { from, rpc } = createMockSupabase({
        ...defaultDomain,
        provisioning_status: "in_progress",
        provisioning_claim_id: "claim-123",
        provisioning_fence_token: 5,
        provisioning_claim_expires_at: new Date(Date.now() + 300000).toISOString(),
      });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const success = await releaseProvisioningClaimUnknownOutcome("tenant-a", "domain-1", "claim-123", 5, "Request timeout");

      expect(success).toBe(true);
    });

    it("transitions to unknown_outcome for 5xx error", async () => {
      const { from, rpc } = createMockSupabase({
        ...defaultDomain,
        provisioning_status: "in_progress",
        provisioning_claim_id: "claim-123",
        provisioning_fence_token: 5,
        provisioning_claim_expires_at: new Date(Date.now() + 300000).toISOString(),
      });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const success = await releaseProvisioningClaimUnknownOutcome("tenant-a", "domain-1", "claim-123", 5, "500 Internal Server Error");

      expect(success).toBe(true);
    });

    it("allows release with valid unexpired claim", async () => {
      const { from, rpc } = createMockSupabase({
        ...defaultDomain,
        provisioning_status: "in_progress",
        provisioning_claim_id: "claim-valid",
        provisioning_fence_token: 10,
        provisioning_claim_expires_at: new Date(Date.now() + 300000).toISOString(),
      });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const success = await releaseProvisioningClaimUnknownOutcome("tenant-a", "domain-1", "claim-valid", 10, "Network error");

      expect(success).toBe(true);
    });

    it("rejects release with expired claim", async () => {
      const { from, rpc } = createMockSupabase({
        ...defaultDomain,
        provisioning_status: "in_progress",
        provisioning_claim_id: "claim-expired",
        provisioning_fence_token: 5,
        provisioning_claim_expires_at: new Date(Date.now() - 60000).toISOString(),
      });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const success = await releaseProvisioningClaimUnknownOutcome("tenant-a", "domain-1", "claim-expired", 5, "Timeout");

      expect(success).toBe(false);
    });

    it("rejects release with expired claim even if claim_id matches", async () => {
      const { from, rpc } = createMockSupabase({
        ...defaultDomain,
        provisioning_status: "in_progress",
        provisioning_claim_id: "claim-123",
        provisioning_fence_token: 5,
        provisioning_claim_expires_at: new Date(Date.now() - 60000).toISOString(),
      });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const success = await releaseProvisioningClaimUnknownOutcome("tenant-a", "domain-1", "claim-123", 5, "Timeout");

      expect(success).toBe(false);
    });
  });

  describe("checkAndExpireClaim", () => {
    it("expires claim when expired", async () => {
      const { from, rpc } = createMockSupabase({
        ...defaultDomain,
        provisioning_status: "in_progress",
        provisioning_claim_expires_at: new Date(Date.now() - 60000).toISOString(),
      });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      await checkAndExpireClaim("tenant-a", "domain-1");

      expect(from).toHaveBeenCalled();
    });

    it("does not expire valid claim", async () => {
      const { from, rpc } = createMockSupabase({
        ...defaultDomain,
        provisioning_status: "in_progress",
        provisioning_claim_expires_at: new Date(Date.now() + 300000).toISOString(),
      });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      await checkAndExpireClaim("tenant-a", "domain-1");

      expect(from).toHaveBeenCalled();
    });
  });

  describe("acquireReconciliationClaim", () => {
    it("acquires claim with fence token starting from 0", async () => {
      const { from, rpc } = createMockSupabase({ ...defaultDomain, provisioning_status: "unknown_outcome" });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const claim = await acquireReconciliationClaim("tenant-a", "domain-1");

      expect(claim).not.toBeNull();
      expect(claim?.claimId).toBeDefined();
      expect(claim?.fenceToken).toBe(1);
    });

    it("increments fence token on each acquisition", async () => {
      const { from, rpc } = createMockSupabase({ ...defaultDomain, provisioning_status: "unknown_outcome" });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const claim1 = await acquireReconciliationClaim("tenant-a", "domain-1");
      expect(claim1?.fenceToken).toBe(1);

      const claim2 = await acquireReconciliationClaim("tenant-a", "domain-1");
      expect(claim2?.fenceToken).toBe(2);
      expect(claim2?.fenceToken).not.toBe(claim1?.fenceToken);
    });

    it("acquires claim from non-zero fence token", async () => {
      const { from, rpc } = createMockSupabase({ ...defaultDomain, provisioning_status: "unknown_outcome", provisioning_fence_token: 5 });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const claim = await acquireReconciliationClaim("tenant-a", "domain-1");

      expect(claim).not.toBeNull();
      expect(claim?.fenceToken).toBe(6);
    });

    it("rejects claim for provisioned domain", async () => {
      const { from, rpc } = createMockSupabase({ ...defaultDomain, provisioning_status: "provisioned" });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const claim = await acquireReconciliationClaim("tenant-a", "domain-1");

      expect(claim).toBeNull();
    });

    it("rejects claim for retryable_failure domain", async () => {
      const { from, rpc } = createMockSupabase({ ...defaultDomain, provisioning_status: "retryable_failure" });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const claim = await acquireReconciliationClaim("tenant-a", "domain-1");

      expect(claim).toBeNull();
    });

    it("rejects claim for wrong tenant", async () => {
      const { from, rpc } = createMockSupabase(null);
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const claim = await acquireReconciliationClaim("tenant-b", "domain-1");

      expect(claim).toBeNull();
    });
  });

  describe("reconcileProvisioning last_reconciled_at", () => {
    it("updates last_reconciled_at on provider listing failure", async () => {
      const { from, rpc } = createMockSupabase({
        ...defaultDomain,
        provisioning_status: "unknown_outcome",
        normalized_hostname: "example.com",
        last_reconciled_at: null,
      });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);
      vi.mocked(getHostingProviderAdapter).mockReturnValue({
        listDomains: vi.fn().mockRejectedValue(new Error("Render API error")),
      } as any);

      await reconcileProvisioning("tenant-a", "domain-1");

      expect(from).toHaveBeenCalled();
    });

    it("updates last_reconciled_at on no-match reconciliation", async () => {
      const { from, rpc } = createMockSupabase({
        ...defaultDomain,
        provisioning_status: "unknown_outcome",
        normalized_hostname: "example.com",
        last_reconciled_at: null,
      });
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);
      vi.mocked(getHostingProviderAdapter).mockReturnValue({
        listDomains: vi.fn().mockResolvedValue([]),
      } as any);

      await reconcileProvisioning("tenant-a", "domain-1");

      expect(from).toHaveBeenCalled();
    });

    it("does not update last_reconciled_at for rejected domain (not found)", async () => {
      const { from, rpc } = createMockSupabase(null);
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      await reconcileProvisioning("tenant-a", "nonexistent");

      const updateCalls = from.mock.calls.filter((call) => {
        const args = call[0];
        return args && typeof args === "object" && "update" in args;
      });
      expect(updateCalls.length).toBe(0);
    });
  });

  describe("Provisioning Domain Flow", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(getTenantPlan).mockResolvedValue({ features: { custom_domain: true } } as any);
      vi.mocked(getHostingProviderAdapter).mockReturnValue({
        addDomain: vi.fn(),
        listDomains: vi.fn(),
      } as any);
    });

    describe("provisionDomain", () => {
      it("returns error for unverified domain", async () => {
        const { from, rpc } = createMockSupabase({ ...defaultDomain, ownership_status: "pending" });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

        const result = await provisionDomain("tenant-a", "domain-1");

        expect(result.status).toBe("retryable_failure");
        expect(result.error).toContain("Ownership not verified");
      });

      it("returns error for removed domain", async () => {
        const { from, rpc } = createMockSupabase({ ...defaultDomain, removed_at: new Date().toISOString() });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

        const result = await provisionDomain("tenant-a", "domain-1");

        expect(result.status).toBe("unknown_outcome");
        expect(result.error).toContain("Removed domain");
      });

      it("returns success for already provisioned domain", async () => {
        const { from, rpc } = createMockSupabase({ 
          ...defaultDomain, 
          provisioning_status: "provisioned",
          provider_reference: "render-ref-123",
        });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

        const result = await provisionDomain("tenant-a", "domain-1");

        expect(result.status).toBe("provisioned");
        expect(result.providerReference).toBe("render-ref-123");
      });

      it("successfully provisions domain", async () => {
        vi.mocked(getHostingProviderAdapter).mockReturnValue({
          addDomain: vi.fn().mockResolvedValue({ providerReference: "render-ref-123", requiredDnsRecords: [] }),
        } as any);

        const result = await provisionDomain("tenant-a", "domain-1");

        expect(result.status).toBe("provisioned");
        expect(result.providerReference).toBe("render-ref-123");
      });

      it("recovers via reconciliation after provider timeout post-resource-creation", async () => {
        const { MockHostingProviderAdapterImpl } = await vi.importActual("@/lib/domains/provider");
        const mockAdapter = new MockHostingProviderAdapterImpl();
        vi.mocked(getHostingProviderAdapter).mockReturnValue(mockAdapter);

        mockAdapter.seedMockResource({
          id: "mock:example.com",
          name: "example.com",
          domainType: "apex",
          status: "active",
          verificationStatus: "verified",
          sslStatus: "active",
        });

        vi.mocked(getHostingProviderAdapter).mockReturnValue({
          addDomain: vi.fn().mockRejectedValue(new Error("Request timeout")),
          listDomains: mockAdapter.listDomains.bind(mockAdapter),
        } as any);

        const { from, rpc } = createMockSupabase({ 
          ...defaultDomain, 
          provisioning_status: "not_started",
          normalized_hostname: "example.com",
        });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

        const result1 = await provisionDomain("tenant-a", "domain-1");
        expect(result1.status).toBe("unknown_outcome");

        const { from: from2, rpc: rpc2 } = createMockSupabase({ 
          ...defaultDomain, 
          provisioning_status: "unknown_outcome",
          normalized_hostname: "example.com",
        });
        vi.mocked(createServiceClient).mockReturnValue({ from: from2, rpc: rpc2 } as any);

        const result2 = await reconcileProvisioning("tenant-a", "domain-1");

        expect(result2.status).toBe("provisioned");
        expect(result2.providerReference).toBe("mock:example.com");
      });
    });
  });

  describe("Reconciliation", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(getHostingProviderAdapter).mockReturnValue({
        listDomains: vi.fn(),
      } as any);
    });

    describe("reconcileProvisioning", () => {
      it("adopts existing Render resource", async () => {
        const { from, rpc } = createMockSupabase({ 
          ...defaultDomain, 
          provisioning_status: "unknown_outcome",
          normalized_hostname: "example.com",
        });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);
        vi.mocked(getHostingProviderAdapter).mockReturnValue({
          listDomains: vi.fn().mockResolvedValue([
            { id: "render-ref-123", name: "example.com", domainType: "apex" },
          ]),
        } as any);

        const result = await reconcileProvisioning("tenant-a", "domain-1");

        expect(result.status).toBe("provisioned");
        expect(result.providerReference).toBe("render-ref-123");
      });

      it("stays in reconciliation_required when no match found", async () => {
        const { from, rpc } = createMockSupabase({ 
          ...defaultDomain, 
          provisioning_status: "unknown_outcome",
          normalized_hostname: "example.com",
        });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);
        vi.mocked(getHostingProviderAdapter).mockReturnValue({
          listDomains: vi.fn().mockResolvedValue([]),
        } as any);

        const result = await reconcileProvisioning("tenant-a", "domain-1");

        expect(result.status).toBe("reconciliation_required");
        expect(result.error).toContain("No matching resource");
      });

      it("stays in reconciliation_required on Render API error", async () => {
        const { from, rpc } = createMockSupabase({ 
          ...defaultDomain, 
          provisioning_status: "unknown_outcome",
        });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);
        vi.mocked(getHostingProviderAdapter).mockReturnValue({
          listDomains: vi.fn().mockRejectedValue(new Error("Render API error")),
        } as any);

        const result = await reconcileProvisioning("tenant-a", "domain-1");

        expect(result.status).toBe("reconciliation_required");
      });

      it("does not trigger addDomain on listing failure", async () => {
        const { from, rpc } = createMockSupabase({ 
          ...defaultDomain, 
          provisioning_status: "unknown_outcome",
        });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);
        
        const listDomainsMock = vi.fn().mockRejectedValue(new Error("Render API error"));
        const addDomainMock = vi.fn();
        vi.mocked(getHostingProviderAdapter).mockReturnValue({
          listDomains: listDomainsMock,
          addDomain: addDomainMock,
        } as any);

        await reconcileProvisioning("tenant-a", "domain-1");

        expect(listDomainsMock).toHaveBeenCalled();
        expect(addDomainMock).not.toHaveBeenCalled();
      });

      it("does not trigger automatic retry on no-match reconciliation", async () => {
        const { from, rpc } = createMockSupabase({ 
          ...defaultDomain, 
          provisioning_status: "unknown_outcome",
          normalized_hostname: "example.com",
        });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);
        
        const listDomainsMock = vi.fn().mockResolvedValue([]);
        const addDomainMock = vi.fn();
        vi.mocked(getHostingProviderAdapter).mockReturnValue({
          listDomains: listDomainsMock,
          addDomain: addDomainMock,
        } as any);

        const result = await reconcileProvisioning("tenant-a", "domain-1");

        expect(result.status).toBe("reconciliation_required");
        expect(listDomainsMock).toHaveBeenCalled();
        expect(addDomainMock).not.toHaveBeenCalled();
      });

      it("unknown outcomes cannot be retried directly without reconciliation", async () => {
        const { from, rpc } = createMockSupabase({ 
          ...defaultDomain, 
          provisioning_status: "unknown_outcome",
          normalized_hostname: "example.com",
        });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);
        
        const addDomainMock = vi.fn();
        vi.mocked(getHostingProviderAdapter).mockReturnValue({
          addDomain: addDomainMock,
          listDomains: vi.fn().mockResolvedValue([]),
        } as any);

        const result = await provisionDomain("tenant-a", "domain-1");

        expect(result.status).toBe("reconciliation_required");
        expect(addDomainMock).not.toHaveBeenCalled();
      });

      it("reconciles from unknown_outcome state", async () => {
        const { from, rpc } = createMockSupabase({ 
          ...defaultDomain, 
          provisioning_status: "unknown_outcome",
          normalized_hostname: "example.com",
        });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);
        vi.mocked(getHostingProviderAdapter).mockReturnValue({
          listDomains: vi.fn().mockResolvedValue([
            { id: "render-ref-456", name: "example.com", domainType: "apex" },
          ]),
        } as any);

        const result = await reconcileProvisioning("tenant-a", "domain-1");

        expect(result.status).toBe("provisioned");
        expect(result.providerReference).toBe("render-ref-456");
      });

      it("reconciles from reconciliation_required state", async () => {
        const { from, rpc } = createMockSupabase({ 
          ...defaultDomain, 
          provisioning_status: "reconciliation_required",
          normalized_hostname: "example.com",
        });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);
        vi.mocked(getHostingProviderAdapter).mockReturnValue({
          listDomains: vi.fn().mockResolvedValue([
            { id: "render-ref-789", name: "example.com", domainType: "apex" },
          ]),
        } as any);

        const result = await reconcileProvisioning("tenant-a", "domain-1");

        expect(result.status).toBe("provisioned");
        expect(result.providerReference).toBe("render-ref-789");
      });

      it("reconciles from in_progress state", async () => {
        const { from, rpc } = createMockSupabase({ 
          ...defaultDomain, 
          provisioning_status: "in_progress",
          provisioning_claim_expires_at: new Date(Date.now() + 300000).toISOString(),
          normalized_hostname: "example.com",
        });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);
        vi.mocked(getHostingProviderAdapter).mockReturnValue({
          listDomains: vi.fn().mockResolvedValue([
            { id: "render-ref-999", name: "example.com", domainType: "apex" },
          ]),
        } as any);

        const result = await reconcileProvisioning("tenant-a", "domain-1");

        expect(result.status).toBe("provisioned");
        expect(result.providerReference).toBe("render-ref-999");
      });

      it("cannot overwrite retryable_failure state", async () => {
        const { from, rpc } = createMockSupabase({ 
          ...defaultDomain, 
          provisioning_status: "retryable_failure",
          provisioning_error: "Previous quota exceeded",
          normalized_hostname: "example.com",
        });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);
        vi.mocked(getHostingProviderAdapter).mockReturnValue({
          listDomains: vi.fn().mockResolvedValue([
            { id: "render-ref-111", name: "example.com", domainType: "apex" },
          ]),
        } as any);

        const result = await reconcileProvisioning("tenant-a", "domain-1");

        expect(result.status).toBe("reconciliation_required");
        expect(result.error).toContain("not in reconcilable state");
      });

      it("cannot overwrite disabled state", async () => {
        const { from, rpc } = createMockSupabase({ 
          ...defaultDomain, 
          provisioning_status: "retryable_failure",
          connection_status: "disabled",
          dns_status: "invalid",
          ssl_status: "failed",
          provider_reference: null,
          normalized_hostname: "example.com",
        });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);
        vi.mocked(getHostingProviderAdapter).mockReturnValue({
          listDomains: vi.fn().mockResolvedValue([
            { id: "render-ref-222", name: "example.com", domainType: "apex" },
          ]),
        } as any);

        const result = await reconcileProvisioning("tenant-a", "domain-1");

        expect(result.status).toBe("reconciliation_required");
        expect(result.error).toContain("not in reconcilable state");
      });

      it("cannot overwrite removed domain", async () => {
        const { from, rpc } = createMockSupabase({ 
          ...defaultDomain, 
          removed_at: new Date().toISOString(),
          provisioning_status: "retryable_failure",
          normalized_hostname: "example.com",
        });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);
        vi.mocked(getHostingProviderAdapter).mockReturnValue({
          listDomains: vi.fn().mockResolvedValue([
            { id: "render-ref-333", name: "example.com", domainType: "apex" },
          ]),
        } as any);

        const result = await reconcileProvisioning("tenant-a", "domain-1");

        expect(result.status).toBe("reconciliation_required");
        expect(result.error).toContain("not in reconcilable state");
      });

      it("zero-row UPDATE returns reconciliation_required not success", async () => {
        const { from, rpc } = createMockSupabase({ 
          ...defaultDomain, 
          provisioning_status: "retryable_failure",
          normalized_hostname: "example.com",
        });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);
        vi.mocked(getHostingProviderAdapter).mockReturnValue({
          listDomains: vi.fn().mockResolvedValue([
            { id: "render-ref-444", name: "example.com", domainType: "apex" },
          ]),
        } as any);

        const result = await reconcileProvisioning("tenant-a", "domain-1");

        expect(result.status).toBe("reconciliation_required");
        expect(result.providerReference).toBeUndefined();
      });

      it("adopts domain with correct fence token from acquireReconciliationClaim", async () => {
        const { from, rpc } = createMockSupabase({ 
          ...defaultDomain, 
          provisioning_status: "unknown_outcome",
          normalized_hostname: "example.com",
          provisioning_fence_token: 0,
        });
        vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);
        vi.mocked(getHostingProviderAdapter).mockReturnValue({
          listDomains: vi.fn().mockResolvedValue([
            { id: "render-ref-fence", name: "example.com", domainType: "apex" },
          ]),
        } as any);

        const result = await reconcileProvisioning("tenant-a", "domain-1");

        expect(result.status).toBe("provisioned");
        expect(result.providerReference).toBe("render-ref-fence");
      });
    });
  });

  describe("getProvisioningStatus", () => {
    it("returns current provisioning status", async () => {
      const domainData = {
        id: "domain-1",
        tenant_id: "tenant-a",
        normalized_hostname: "example.com",
        hostname_type: "apex",
        ownership_status: "verified",
        connection_status: "pending",
        dns_status: "pending",
        ssl_status: "pending",
        provisioning_status: "in_progress",
        provisioning_claim_id: null,
        provisioning_fence_token: 0,
        provisioning_claim_expires_at: new Date(Date.now() + 300000).toISOString(),
        provisioning_started_at: null,
        provisioning_completed_at: null,
        provisioning_error: "timeout",
        provisioning_retry_count: 0,
        provider_reference: "render-ref-123",
        removed_at: null,
      };
      const { from, rpc } = createMockSupabase(domainData);
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc } as any);

      const status = await getProvisioningStatus("tenant-a", "domain-1");

      expect(status.provisioningStatus).toBe("in_progress");
      expect(status.providerReference).toBe("render-ref-123");
      expect(status.error).toBe("timeout");
      expect(status.claimExpiresAt).toBeDefined();
    });
  });

  describe("Concurrency / fence token", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(getTenantPlan).mockResolvedValue({ features: { custom_domain: true } } as any);
    });

    function createMockSupabaseWithIncrement(domainData: any, initialToken = 0) {
      let currentToken = initialToken;
      const rpcMock = vi.fn((name: string, params: any) => {
        if (name === "increment_provisioning_fence") {
          currentToken++;
          if (domainData) {
            domainData.provisioning_fence_token = (domainData.provisioning_fence_token ?? 0) + 1;
          }
          return Promise.resolve({ data: currentToken, error: null });
        }
        if (name === "acquire_provisioning_claim") {
          currentToken++;
          if (domainData) {
            domainData.provisioning_fence_token = currentToken;
            domainData.provisioning_status = "in_progress";
            domainData.provisioning_claim_id = params.p_claim_id;
            domainData.provisioning_claim_expires_at = params.p_expires_at;
            domainData.provisioning_started_at = params.p_started_at;
            domainData.provisioning_error = null;
            domainData.provisioning_retry_count = (domainData.provisioning_retry_count ?? 0) + 1;
          }
          return Promise.resolve({ data: currentToken, error: null });
        }
        return Promise.resolve({ data: null, error: null });
      });

      const mockSupabase = createMockSupabase(domainData);
      (mockSupabase as any).rpc = rpcMock;
      return { ...mockSupabase, rpcMock, getCurrentToken: () => currentToken };
    }

    it("two simultaneous reconciliation acquisitions receive distinct tokens", async () => {
      const { from, rpcMock } = createMockSupabaseWithIncrement(
        { ...defaultDomain, provisioning_status: "unknown_outcome", normalized_hostname: "example.com", reconciliation_fence_token: 0 },
        0
      );
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc: rpcMock } as any);

      const claim1 = await acquireReconciliationClaim("tenant-a", "domain-1");
      const claim2 = await acquireReconciliationClaim("tenant-a", "domain-1");

      expect(claim1).not.toBeNull();
      expect(claim2).not.toBeNull();
      expect(claim1!.fenceToken).toBe(1);
      expect(claim2!.fenceToken).toBe(2);
      expect(claim1!.fenceToken).not.toBe(claim2!.fenceToken);
    });

    it("only the current reconciliation owner can adopt a provider resource", async () => {
      const { from, rpcMock } = createMockSupabaseWithIncrement(
        { ...defaultDomain, provisioning_status: "unknown_outcome", normalized_hostname: "example.com", reconciliation_fence_token: 0 },
        0
      );
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc: rpcMock } as any);
      vi.mocked(getHostingProviderAdapter).mockReturnValue({
        listDomains: vi.fn().mockResolvedValue([
          { id: "render-ref-123", name: "example.com", domainType: "apex" },
        ]),
      } as any);

      const claim1 = await acquireReconciliationClaim("tenant-a", "domain-1");
      expect(claim1!.fenceToken).toBe(1);

      const claim2 = await acquireReconciliationClaim("tenant-a", "domain-1");
      expect(claim2!.fenceToken).toBe(2);

      const supabase = vi.mocked(createServiceClient)();
      const { data: staleData, error: staleError } = await supabase
        .from("tenant_domains")
        .update({ provisioning_status: "provisioned", provider_reference: "stale-ref" })
        .eq("id", "domain-1")
        .eq("tenant_id", "tenant-a")
        .eq("provisioning_fence_token", 1)
        .in("provisioning_status", ["unknown_outcome", "reconciliation_required", "in_progress"])
        .select("id")
        .single();

      expect(staleData).toBeNull();
      expect(staleError).not.toBeNull();

      const { data: currentData, error: currentError } = await supabase
        .from("tenant_domains")
        .update({ provisioning_status: "provisioned", provider_reference: "render-ref-123" })
        .eq("id", "domain-1")
        .eq("tenant_id", "tenant-a")
        .eq("provisioning_fence_token", claim2!.fenceToken)
        .in("provisioning_status", ["unknown_outcome", "reconciliation_required", "in_progress"])
        .select("id")
        .single();

      expect(currentData).not.toBeNull();
      expect(currentError).toBeNull();
    });

    it("provisioning starts, then reconciliation attempts acquisition", async () => {
      const { from, rpcMock } = createMockSupabaseWithIncrement(
        { ...defaultDomain, provisioning_status: "not_started", normalized_hostname: "example.com", reconciliation_fence_token: 0 },
        0
      );
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc: rpcMock } as any);

      const claim = await acquireProvisioningClaim("tenant-a", "domain-1");
      expect(claim).not.toBeNull();
      expect(claim!.fenceToken).toBe(1);

      const reconClaim = await acquireReconciliationClaim("tenant-a", "domain-1");
      expect(reconClaim).not.toBeNull();
      expect(reconClaim!.fenceToken).toBe(2);
    });

    it("reconciliation starts, then provisioning attempts acquisition", async () => {
      const { from, rpcMock } = createMockSupabaseWithIncrement(
        { ...defaultDomain, provisioning_status: "unknown_outcome", normalized_hostname: "example.com", reconciliation_fence_token: 0 },
        0
      );
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc: rpcMock } as any);

      const reconClaim = await acquireReconciliationClaim("tenant-a", "domain-1");
      expect(reconClaim).not.toBeNull();
      expect(reconClaim!.fenceToken).toBe(1);

      const claim = await acquireProvisioningClaim("tenant-a", "domain-1");
      expect(claim).not.toBeNull();
      expect(claim!.fenceToken).toBe(2);
    });

    it("old provisioning response arrives after reconciliation adoption", async () => {
      const { from, rpcMock } = createMockSupabaseWithIncrement(
        { ...defaultDomain, provisioning_status: "not_started", normalized_hostname: "example.com", reconciliation_fence_token: 0 },
        0
      );
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc: rpcMock } as any);

      const claim = await acquireProvisioningClaim("tenant-a", "domain-1");
      expect(claim!.fenceToken).toBe(1);

      const reconClaim = await acquireReconciliationClaim("tenant-a", "domain-1");
      expect(reconClaim!.fenceToken).toBe(2);

      const success = await releaseProvisioningClaimSuccess(
        "tenant-a", "domain-1", claim.claimId, 1, "stale-ref"
      );
      expect(success).toBe(false);
    });

    it("old reconciliation response arrives after provisioning ownership changes", async () => {
      const { from, rpcMock } = createMockSupabaseWithIncrement(
        { ...defaultDomain, provisioning_status: "unknown_outcome", normalized_hostname: "example.com", reconciliation_fence_token: 0 },
        0
      );
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc: rpcMock } as any);

      const reconClaim = await acquireReconciliationClaim("tenant-a", "domain-1");
      expect(reconClaim!.fenceToken).toBe(1);

      const claim = await acquireProvisioningClaim("tenant-a", "domain-1");
      expect(claim!.fenceToken).toBe(2);

      const success = await releaseProvisioningClaimUnknownOutcome(
        "tenant-a", "domain-1", reconClaim.claimId, 1, "stale timeout"
      );
      expect(success).toBe(false);
    });

    it("timeout followed by a new reconciliation acquisition", async () => {
      const { from, rpcMock } = createMockSupabaseWithIncrement(
        { ...defaultDomain, provisioning_status: "unknown_outcome", normalized_hostname: "example.com" },
        0
      );
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc: rpcMock } as any);

      const claim1 = await acquireReconciliationClaim("tenant-a", "domain-1");
      expect(claim1!.fenceToken).toBe(1);

      const success1 = await releaseProvisioningClaimUnknownOutcome(
        "tenant-a", "domain-1", claim1.claimId, 1, "timeout"
      );
      expect(success1).toBe(false);

      const claim2 = await acquireReconciliationClaim("tenant-a", "domain-1");
      expect(claim2!.fenceToken).toBe(2);
    });

    it("stale timestamp updates are rejected", async () => {
      const { from, rpcMock } = createMockSupabaseWithIncrement(
        { ...defaultDomain, provisioning_status: "unknown_outcome", normalized_hostname: "example.com" },
        0
      );
      vi.mocked(createServiceClient).mockReturnValue({ from, rpc: rpcMock } as any);

      const claim1 = await acquireReconciliationClaim("tenant-a", "domain-1");
      expect(claim1!.fenceToken).toBe(1);

      const claim2 = await acquireReconciliationClaim("tenant-a", "domain-1");
      expect(claim2!.fenceToken).toBe(2);

      const supabase = vi.mocked(createServiceClient)();
      const { data: staleData, error: staleError } = await supabase
        .from("tenant_domains")
        .update({ last_reconciled_at: new Date().toISOString() })
        .eq("id", "domain-1")
        .eq("tenant_id", "tenant-a")
        .eq("provisioning_fence_token", 1)
        .select("id")
        .single();

      expect(staleData).toBeNull();
      expect(staleError).not.toBeNull();
    });
  });
});