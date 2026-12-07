import { NextRequest, NextResponse } from "next/server";
import { requireTenantAdmin } from "@/lib/auth/tenant";
import { handleAuthError } from "@/lib/auth/errors";
import { createServiceClient } from "@/lib/supabase/admin";

export async function GET(req: NextRequest, { params }: { params: Promise<{ tenantId: string; domainId: string }> }) {
  const { tenantId, domainId } = await params;
  try {
    await requireTenantAdmin(tenantId);
    const supabase = createServiceClient();
    const { data: domain } = await supabase
      .from("tenant_domains")
      .select("normalized_hostname, verification_token_hash")
      .eq("id", domainId)
      .eq("tenant_id", tenantId)
      .maybeSingle();
    if (!domain) return NextResponse.json({ error: "Not found" }, { status: 404 });
    // Provider not configured: no records fabricated
    return NextResponse.json({
      providerConfigured: false,
      records: [],
      message: "Hosting provider not configured. DNS records unavailable.",
    });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
