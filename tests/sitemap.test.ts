import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => {
  const tenants = [
    { id: "t1", slug: "shop1", is_active: true },
    { id: "t2", slug: "shop2", is_active: true },
  ];
  const products = [
    { id: "p1", slug: "prod1", tenant_id: "t1", is_active: true, is_archived: false },
    { id: "p2", slug: "prod2", tenant_id: "t2", is_active: true, is_archived: false },
  ];

  function makeQuery(rows: any[]) {
    let filtered = [...rows];
    const q: any = {
      select: () => q,
      eq: (col: string, val: any) => { filtered = filtered.filter((r) => r[col] === val); return q; },
      in: (col: string, vals: any[]) => { filtered = filtered.filter((r) => vals.includes(r[col])); return q; },
      order: () => q,
      range: (from: number, to: number) => { q._rows = filtered.slice(from, to + 1); return q; },
      then: (resolve: any) => resolve({ data: q._rows ?? filtered, count: filtered.length, error: null }),
    };
    return q;
  }

  const supabase = {
    from: (table: string) => {
      if (table === "tenants") {
        const q = makeQuery(tenants);
        q.select = (_cols: any, opts?: any) => {
          if (opts?.head) q._count = tenants.length;
          return q;
        };
        return q;
      }
      if (table === "products") {
        const q = makeQuery(products);
        q.select = (_cols: any, opts?: any) => {
          if (opts?.head) q._count = products.length;
          return q;
        };
        return q;
      }
      return makeQuery([]);
    },
  };

  return { createServiceClient: () => supabase };
});

vi.mock("@/lib/storefront/urls", () => ({
  getPlatformBaseUrl: () => "https://example.com",
  platformCanonical: (p: string) => `https://example.com${p}`,
}));

import { generateSitemaps, default as sitemap } from "@/app/sitemap";
import { getShardIds } from "@/lib/sitemap";

describe("sitemap", () => {
  it("generates shards", async () => {
    const shards = await generateSitemaps();
    expect(shards.length).toBeGreaterThan(0);
  });

  it("shard 0 returns urls", async () => {
    const urls = await sitemap({ id: 0 });
    expect(urls.length).toBe(2);
  });

  it("product shard returns urls", async () => {
    const urls = await sitemap({ id: 1 });
    expect(urls.length).toBe(2);
  });
});

describe("shard ids", () => {
  it("empty", () => expect(getShardIds(0, 0)).toEqual([0]));
  it("1 store", () => expect(getShardIds(1, 0)).toEqual([0]));
  it("49999 stores", () => expect(getShardIds(49999, 0)).toEqual([0]));
  it("50000 stores", () => expect(getShardIds(50000, 0)).toEqual([0]));
  it("50001 stores", () => expect(getShardIds(50001, 0)).toEqual([0, 1]));
  it("100000 stores", () => expect(getShardIds(100000, 0)).toEqual([0, 1]));
  it("100001 stores", () => expect(getShardIds(100001, 0)).toEqual([0, 1, 2]));
  it("products after stores", () => expect(getShardIds(1, 50001)).toEqual([0, 1, 2]));
  it("no duplicate ids", () => {
    const ids = getShardIds(50000, 50000);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("xml size", () => {
  it("below 50MB", () => {
    const entrySize = `<url><loc>${"x".repeat(273)}</loc></url>`.length;
    expect(entrySize * 50000).toBeLessThan(50 * 1024 * 1024);
  });
});
