import { NextRequest, NextResponse } from "next/server";
import { requireTenantAdmin } from "@/lib/auth/tenant";
import { handleAuthError } from "@/lib/auth/errors";
import { verifyOwnership, provisionDomain } from "@/lib/domains/service";
import { validateDomainId } from "@/lib/domains/validation";

export async function POST(req: NextRequest, { params }: { params: Promise<{ tenantId: string; domainId: string }> }) {
  const { tenantId, domainId } = await params;
  try {
    await requireTenantAdmin(tenantId);
    validateDomainId(domainId);
    const { checkRateLimit } = await import("@/lib/domains/rate-limit");
    const rl = await checkRateLimit(tenantId, "domain_verify", tenantId, 5, 300);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(rl.retryAfter) } });
    }
    const result = await verifyOwnership(tenantId, domainId);
    
    // If verification successful, trigger provisioning
    if (result.status === "verified") {
      const provisionResult = await provisionDomain(tenantId, domainId);
      return NextResponse.json({ status: result.status, provisioning: provisionResult });
    }
    
    return NextResponse.json({ status: result.status });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: "Failed to verify domain" }, { status: 400 });
  }
}
