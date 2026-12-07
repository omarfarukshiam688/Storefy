import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { getPlatformBaseUrl } from "@/lib/storefront/urls";

export const dynamic = "force-dynamic";

export async function GET() {
  const base = getPlatformBaseUrl();
  if (!base) {
    return new NextResponse("", { status: 200, headers: { "Content-Type": "application/xml" } });
  }

  const supabase = createServiceClient();
  const { data: tenants } = await supabase.from("tenants").select("id").eq("is_active", true);
  const tenantIds = (tenants ?? []).map((t) => t.id);

  let total = 0;
  if (tenantIds.length > 0) {
    const { count } = await supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .in("tenant_id", tenantIds)
      .eq("is_active", true)
      .eq("is_archived", false);
    total = count ?? 0;
  }

  const productShards = tenantIds.length === 0 ? 0 : Math.max(1, Math.ceil(total / 50000));
  const ids = [0, ...Array.from({ length: productShards }, (_, i) => i + 1)];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${ids.map((id) => `  <sitemap><loc>${base}/sitemap/${id}.xml</loc></sitemap>`).join("\n")}
</sitemapindex>`;

  return new NextResponse(xml, { status: 200, headers: { "Content-Type": "application/xml" } });
}
