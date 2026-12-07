import type { MetadataRoute } from "next";
import { getPlatformBaseUrl } from "@/lib/storefront/urls";

export default function robots(): MetadataRoute.Robots {
  const base = getPlatformBaseUrl();
  const rules: MetadataRoute.Robots["rules"] = {
    userAgent: "*",
    allow: "/",
    disallow: [
      "/admin",
      "/platform",
      "/dashboard",
      "/api",
      "/login",
      "/signup",
      "/s/*/cart",
      "/s/*/checkout",
      "/s/*/order-success",
    ],
  };

  const result: MetadataRoute.Robots = { rules };
  if (base) {
    result.sitemap = `${base}/sitemap-index.xml`;
  }
  return result;
}
