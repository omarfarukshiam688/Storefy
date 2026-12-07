import type { MetadataRoute } from "next";
import { createServiceClient } from "@/lib/supabase/admin";
import { getPlatformBaseUrl, platformCanonical } from "@/lib/storefront/urls";
import { getShardIds } from "@/lib/sitemap";

export const revalidate = 3600;

const SHARD_SIZE = 50000;

export async function generateSitemaps() {
  const base = getPlatformBaseUrl();
  if (!base) return [{ id: 0 }];

  const supabase = createServiceClient();

  const { data: tenants, error: tenantsError } = await supabase
    .from("tenants")
    .select("id")
    .eq("is_active", true);
  if (tenantsError) throw new Error("Failed to load tenants");

  const tenantIds = (tenants ?? []).map((t) => t.id);

  let totalProducts = 0;
  if (tenantIds.length > 0) {
    const { count: productCount, error: productCountError } = await supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .in("tenant_id", tenantIds)
      .eq("is_active", true)
      .eq("is_archived", false);
    if (productCountError) throw new Error("Failed to count products");
    totalProducts = productCount ?? 0;
  }

  const totalStores = (tenants ?? []).length;
  const ids = getShardIds(totalStores, totalProducts);
  return ids.map((id) => ({ id }));
}

export default async function sitemap({ id }: { id: number }): Promise<MetadataRoute.Sitemap> {
  const base = getPlatformBaseUrl();
  if (!base) return [];

  const supabase = createServiceClient();

  const { count: storeCount, error: storeCountError } = await supabase
    .from("tenants")
    .select("id", { count: "exact", head: true })
    .eq("is_active", true);
  if (storeCountError) throw new Error("Failed to count tenants");
  const totalStores = storeCount ?? 0;
  const storeShards = Math.max(1, Math.ceil(totalStores / SHARD_SIZE));

  if (id < storeShards) {
    const from = id * SHARD_SIZE;
    const to = from + SHARD_SIZE - 1;
    const { data: tenants, error: tenantsError } = await supabase
      .from("tenants")
      .select("id, slug")
      .eq("is_active", true)
      .order("id", { ascending: true })
      .range(from, to);
    if (tenantsError) throw new Error("Failed to load tenants");

    const urls: MetadataRoute.Sitemap = [];
    for (const t of tenants ?? []) {
      const url = platformCanonical(`/s/${t.slug}`);
      if (url) urls.push({ url });
    }
    return urls;
  }

  const { data: tenants, error: tenantsError } = await supabase
    .from("tenants")
    .select("id")
    .eq("is_active", true);
  if (tenantsError) throw new Error("Failed to load tenants");
  const tenantIds = (tenants ?? []).map((t) => t.id);
  if (tenantIds.length === 0) return [];

  const productShardIndex = id - storeShards;
  const from = productShardIndex * SHARD_SIZE;
  const to = from + SHARD_SIZE - 1;

  const { data: products, error: productsError } = await supabase
    .from("products")
    .select("slug, tenant_id")
    .in("tenant_id", tenantIds)
    .eq("is_active", true)
    .eq("is_archived", false)
    .order("id", { ascending: true })
    .range(from, to);
  if (productsError) throw new Error("Failed to load products");

  const { data: tenantRows, error: tenantRowsError } = await supabase
    .from("tenants")
    .select("id, slug")
    .in("id", tenantIds);
  if (tenantRowsError) throw new Error("Failed to load tenants");

  const tenantMap = new Map((tenantRows ?? []).map((t) => [t.id, t.slug]));

  const urls: MetadataRoute.Sitemap = [];
  for (const p of products ?? []) {
    const slug = tenantMap.get(p.tenant_id);
    if (!slug) continue;
    const url = platformCanonical(`/s/${slug}/products/${p.slug}`);
    if (url) urls.push({ url });
  }
  return urls;
}
