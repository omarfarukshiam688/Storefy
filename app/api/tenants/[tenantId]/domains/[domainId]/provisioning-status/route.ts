import { NextRequest, NextResponse } from "next/server";
import { requireTenantAdmin } from "@/lib/auth/tenant";
import { handleAuthError } from "@/lib/auth/errors";
import { getProvisioningStatus } from "@/lib/domains/service";
import { validateDomainId } from "@/lib/domains/validation";

export async function GET(req: NextRequest, { params }: { params: Promise<{ tenantId: string; domainId: string }> }) {
  const { tenantId, domainId } = await params;
  try {
    await requireTenantAdmin(tenantId);
    validateDomainId(domainId);
    const status = await getProvisioningStatus(tenantId, domainId);
    return NextResponse.json(status);
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: "Failed to get provisioning status" }, { status: 400 });
  }
}