import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { validatePublicEnv } from "@/lib/env";

const AUTH_ROUTES = ["/login", "/signup", "/forgot-password", "/verify-email"];
const PROTECTED_ROUTES = ["/admin", "/platform", "/dashboard"];

function normalizeHost(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  // Handle IPv6 bracketed host: [::1] or [::1]:port
  if (trimmed.startsWith("[")) {
    const close = trimmed.indexOf("]");
    if (close === -1) return null;
    const ipv6 = trimmed.slice(0, close + 1);
    const rest = trimmed.slice(close + 1);
    if (rest !== "" && !rest.startsWith(":")) return null;
    if (rest.includes(":") && rest.split(":").length > 2) return null;
    let host = ipv6;
    if (host.endsWith(".")) host = host.slice(0, -1);
    return host;
  }

  // IPv4 / hostname with optional port
  const parts = trimmed.split(":");
  if (parts.length > 2) return null;
  let host = parts[0];
  if (!host) return null;
  if (host.endsWith(".")) host = host.slice(0, -1);
  if (!/^[a-z0-9.-]+$/.test(host)) return null;
  return host;
}

function isTrustedHost(host: string): boolean {
  const normalized = normalizeHost(host);
  if (!normalized) return false;

  const isDev = process.env.NODE_ENV !== "production";

  if (isDev) {
    if (normalized === "localhost" || normalized === "127.0.0.1" || normalized === "[::1]") {
      return true;
    }
  }

  const siteUrl = validatePublicEnv().NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) {
    // In production fail closed; in dev allow localhost already handled.
    return isDev ? false : false;
  }

  let trusted: string | null = null;
  try {
    trusted = normalizeHost(new URL(siteUrl).host);
  } catch {
    trusted = null;
  }

  if (!trusted) {
    return false;
  }

  return normalized === trusted;
}

export async function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  if (!isTrustedHost(host)) {
    return new NextResponse("Invalid host", { status: 400 });
  }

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

  const path = request.nextUrl.pathname;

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
