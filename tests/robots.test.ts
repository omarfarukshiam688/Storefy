import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/storefront/urls", () => ({
  getPlatformBaseUrl: () => "https://example.com",
}));

import robots from "@/app/robots";

describe("robots", () => {
  it("allows public and disallows private", () => {
    const r = robots();
    const rules = r.rules as any;
    expect(rules.disallow).toContain("/admin");
    expect(rules.disallow).toContain("/dashboard");
    expect(rules.disallow).toContain("/s/*/cart");
    expect(rules.disallow).toContain("/s/*/checkout");
    expect(rules.disallow).toContain("/s/*/order-success");
    expect(r.sitemap).toBe("https://example.com/sitemap-index.xml");
  });
});
