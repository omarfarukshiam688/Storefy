import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/plans", () => ({
  getTenantPlan: vi.fn(),
}));

import { getTenantPlan } from "@/lib/plans";
import { assertEntitlement } from "@/lib/domains/service";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("assertEntitlement", () => {
  it("rejects STARTER plan when custom domains are disabled", async () => {
    vi.mocked(getTenantPlan).mockResolvedValue({
      id: "starter-plan",
      name: "STARTER",
      features: { custom_domain: false },
    } as any);

    await expect(assertEntitlement({ features: { custom_domain: false } } as any))
      .rejects.toThrow("Custom domain not available on current plan");
  });

  it("accepts GROWTH plan when custom domains enabled", async () => {
    await expect(assertEntitlement({ features: { custom_domain: true } } as any))
      .resolves.toBeUndefined();
  });

  it("accepts BUSINESS plan when custom domains enabled", async () => {
    await expect(assertEntitlement({ features: { custom_domain: true } } as any))
      .resolves.toBeUndefined();
  });

  it("rejects null plan", async () => {
    await expect(assertEntitlement(null)).rejects.toThrow("Custom domain not available on current plan");
  });

  it("rejects plan without custom_domain feature", async () => {
    await expect(assertEntitlement({ features: {} } as any))
      .rejects.toThrow("Custom domain not available on current plan");
  });

  it("rejects undefined features", async () => {
    await expect(assertEntitlement({} as any))
      .rejects.toThrow("Custom domain not available on current plan");
  });
});
