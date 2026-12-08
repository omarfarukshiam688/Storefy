import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { validatePublicEnv } from "@/lib/env";
import { getTenantByDomain } from "@/lib/domains/resolution";
import { normalizeHostname } from "@/lib/domains/hostname";

const AUTH_ROUTES = ["/login", "/signup", "/forgot-password", "/verify-email"];
const PROTECTED_ROUTES = ["/admin", "/platform", "/dashboard"];
const STOREFRONT_PATH_PREFIXES = ["/products", "/categories", "/cart", "/checkout", "/order-success"];

function isTrustedHost(host: string): boolean {
  const normalized = normalizeHostname(host);
  if (!normalized) return false;

  const isDev = process.env.NODE_ENV !== "production";

  if (isDev) {
    if (normalized === "localhost" || normalized === "127.0.0.1" || normalized === "[::1]") {
      return true;
    }
  }

  const siteUrl = validatePublicEnv().NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) {
    return isDev ? false : false;
  }

  let trustedHost: string | null;
  try {
    trustedHost = normalizeHostname(new URL(siteUrl).host);
  } catch {
    return false;
  }

  if (!trustedHost) {
    return false;
  }

  // Existing: match against NEXT_PUBLIC_SITE_URL
  if (normalized === trustedHost) {
    return true;
  }

  // New: match against RENDER_SERVICE_HOSTNAME when HOSTING_PROVIDER=render.
  // This allows the Render platform hostname to be recognized as a trusted
  // platform domain, routing /s/[slug] requests to the platform branch
  // instead of the custom-domain branch.
  const hostingProvider = process.env.HOSTING_PROVIDER;
  const renderServiceHostname = process.env.RENDER_SERVICE_HOSTNAME;
  if (hostingProvider === "render" && renderServiceHostname) {
    if (normalized === normalizeHostname(renderServiceHostname)) {
      return true;
    }
  }

  return false;
}

function isStorefrontPath(path: string): boolean {
  if (path === "/") return true;
  return STOREFRONT_PATH_PREFIXES.some((prefix) => path.startsWith(prefix));
}

function isPlatformPath(path: string): boolean {
  return PROTECTED_ROUTES.some((route) => path.startsWith(route)) ||
    path.startsWith("/api/") ||
    AUTH_ROUTES.some((route) => path.startsWith(route));
}

export async function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  const normalizedHost = normalizeHostname(host);
  
  if (!normalizedHost) {
    return new NextResponse("Invalid host", { status: 400 });
  }

  const isPlatformDomain = isTrustedHost(host);
  const path = request.nextUrl.pathname;

  // If it's a custom domain (not the platform domain)
  if (!isPlatformDomain) {
    // Resolve tenant from custom domain
    const tenant = await getTenantByDomain(normalizedHost);
    
    if (!tenant) {
      // Unknown custom domain - return 404
      return new NextResponse("Store not found", { status: 404 });
    }

    // Custom domains should only serve storefront paths
    if (!isStorefrontPath(path) || isPlatformPath(path)) {
      return new NextResponse("Not found", { status: 404 });
    }

    // Rewrite to the slug-based storefront path
    const rewriteUrl = new URL(`/s/${tenant.slug}${path}${request.nextUrl.search}`, request.url);
    return NextResponse.rewrite(rewriteUrl);
  }

  // Platform domain - proceed with normal auth flow
  let response = NextResponse.next({ request });

  const env = validatePublicEnv();
  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user && AUTH_ROUTES.some((route) => path.startsWith(route))) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  if (!user && PROTECTED_ROUTES.some((route) => path.startsWith(route))) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  await supabase.auth.getSession();

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/auth).*)"],
};
