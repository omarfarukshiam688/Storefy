import { NextRequest, NextResponse } from "next/server";
import { requireTenantMembership } from "@/lib/auth/tenant";
import { handleAuthError } from "@/lib/auth/errors";
import { getTenantPlan } from "@/lib/plans";

export async function GET(req: NextRequest, { params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await params;
  try {
    await requireTenantMembership(tenantId);
    const plan = await getTenantPlan(tenantId);
    if (!plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }
    return NextResponse.json({ plan });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}