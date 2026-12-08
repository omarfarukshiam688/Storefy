import { NextRequest, NextResponse } from "next/server";
import { requireTenantAdmin } from "@/lib/auth/tenant";
import { handleAuthError } from "@/lib/auth/errors";
import { listDomains, addDomain } from "@/lib/domains/service";
import { validateAddDomain } from "@/lib/domains/validation";

export async function GET(req: NextRequest, { params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await params;
  try {
    await requireTenantAdmin(tenantId);
    const domains = await listDomains(tenantId);
    return NextResponse.json({ domains });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await params;
  try {
    await requireTenantAdmin(tenantId);
    const { checkRateLimit } = await import("@/lib/domains/rate-limit");
    const rl = await checkRateLimit(tenantId, "domain_add", tenantId, 10, 3600);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(rl.retryAfter) } });
    }
    const body = await req.json();
    const { hostname } = validateAddDomain(body);
    const result = await addDomain(tenantId, hostname);
    return NextResponse.json({ domain: result.domain, verificationChallenge: result.verificationChallenge }, { status: 201 });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to add domain" }, { status: 400 });
  }
}
