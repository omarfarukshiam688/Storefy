import { NextRequest, NextResponse } from "next/server";
import { requireTenantAdmin } from "@/lib/auth/tenant";
import { handleAuthError } from "@/lib/auth/errors";
import { setPrimary, removeDomain } from "@/lib/domains/service";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ tenantId: string; domainId: string }> }) {
  const { tenantId, domainId } = await params;
  try {
    await requireTenantAdmin(tenantId);
    const body = await req.json();
    if (body.is_primary) await setPrimary(tenantId, domainId);
    return NextResponse.json({ success: true });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ tenantId: string; domainId: string }> }) {
  const { tenantId, domainId } = await params;
  try {
    await requireTenantAdmin(tenantId);
    await removeDomain(tenantId, domainId);
    return NextResponse.json({ success: true });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
