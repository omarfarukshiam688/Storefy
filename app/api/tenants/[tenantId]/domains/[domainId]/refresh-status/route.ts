import { NextRequest, NextResponse } from "next/server";
import { requireTenantAdmin } from "@/lib/auth/tenant";
import { handleAuthError } from "@/lib/auth/errors";
import { refreshDomainStatus } from "@/lib/domains/service";
import { validateDomainId } from "@/lib/domains/validation";

export async function POST(req: NextRequest, { params }: { params: Promise<{ tenantId: string; domainId: string }> }) {
  const { tenantId, domainId } = await params;
  try {
    await requireTenantAdmin(tenantId);
    validateDomainId(domainId);
    const { checkRateLimit } = await import("@/lib/domains/rate-limit");
    const rl = await checkRateLimit(tenantId, "domain_refresh", tenantId, 10, 300);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(rl.retryAfter) } });
    }
    const domain = await refreshDomainStatus(tenantId, domainId);
    return NextResponse.json({
      providerConfigured: domain.provider_reference !== null,
      connectionStatus: domain.connection_status,
      dnsStatus: domain.dns_status,
      sslStatus: domain.ssl_status,
    });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: "Failed to refresh domain status" }, { status: 400 });
  }
}
