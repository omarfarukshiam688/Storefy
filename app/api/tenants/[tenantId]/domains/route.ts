import { NextRequest, NextResponse } from "next/server";
import { requireTenantAdmin } from "@/lib/auth/tenant";
import { handleAuthError } from "@/lib/auth/errors";
import { listDomains, addDomain } from "@/lib/domains/service";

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
    const result = await addDomain(tenantId, body.hostname);
    return NextResponse.json({ domain: result.domain, verificationChallenge: result.verificationChallenge }, { status: 201 });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
