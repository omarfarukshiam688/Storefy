import { validatePublicEnv } from "@/lib/env";

export function getPlatformBaseUrl(): string | null {
  const raw = validatePublicEnv().NEXT_PUBLIC_SITE_URL;
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

export function platformCanonical(path: string): string | undefined {
  const base = getPlatformBaseUrl();
  if (!base) return undefined;
  const cleaned = path.startsWith("/") ? path : `/${path}`;
  return `${base}${cleaned}`;
}
export function storefrontPath(basePath: string, ...segments: (string | number)[]): string {
  const cleaned = segments
    .map((s) => String(s).replace(/^\/+/, "").replace(/\/+$/, ""))
    .filter(Boolean)
    .join("/");
  const base = basePath.replace(/\/+$/, "");
  if (!cleaned) return base || "/";
  return `${base}/${cleaned}`;
}

export const StorefrontUrls = {
  home: (basePath: string) => storefrontPath(basePath),
  products: (basePath: string) => storefrontPath(basePath, "products"),
  product: (basePath: string, slug: string) => storefrontPath(basePath, "products", slug),
  categories: (basePath: string, slug: string) => storefrontPath(basePath, "categories", slug),
  cart: (basePath: string) => storefrontPath(basePath, "cart"),
  checkout: (basePath: string) => storefrontPath(basePath, "checkout"),
  orderSuccess: (basePath: string) => storefrontPath(basePath, "order-success"),
};
