import { NextRequest, NextResponse } from "next/server";
import { requireTenantAdmin } from "@/lib/auth/tenant";
import { handleAuthError } from "@/lib/auth/errors";
import { setPrimary, removeDomain } from "@/lib/domains/service";
import { validateSetPrimary, validateDomainId } from "@/lib/domains/validation";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ tenantId: string; domainId: string }> }) {
  const { tenantId, domainId } = await params;
  try {
    await requireTenantAdmin(tenantId);
    const { checkRateLimit } = await import("@/lib/domains/rate-limit");
    const rl = await checkRateLimit(tenantId, "set_primary", tenantId, 5, 3600);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(rl.retryAfter) } });
    }
    validateDomainId(domainId);
    const body = await req.json();
    const { is_primary } = validateSetPrimary(body);
    if (is_primary) await setPrimary(tenantId, domainId);
    return NextResponse.json({ success: true });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to update domain" }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ tenantId: string; domainId: string }> }) {
  const { tenantId, domainId } = await params;
  try {
    await requireTenantAdmin(tenantId);
    validateDomainId(domainId);
    const result = await removeDomain(tenantId, domainId);
    if (result.status === "removed") {
      return NextResponse.json({ success: true });
    }
    // Provider removal failed — domain is in pending state, do not report success.
    return NextResponse.json(
      { status: "pending", provider_reference: result.provider_reference, error: "Provider removal pending retry" },
      { status: 202 }
    );
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: "Failed to remove domain" }, { status: 400 });
  }
}
