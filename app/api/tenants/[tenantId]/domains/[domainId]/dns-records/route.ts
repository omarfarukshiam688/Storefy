import { NextRequest, NextResponse } from "next/server";
import { requireTenantAdmin } from "@/lib/auth/tenant";
import { handleAuthError } from "@/lib/auth/errors";
import { getDomain, getRequiredDnsRecords } from "@/lib/domains/service";
import { validateDomainId } from "@/lib/domains/validation";

export async function GET(req: NextRequest, { params }: { params: Promise<{ tenantId: string; domainId: string }> }) {
  const { tenantId, domainId } = await params;
  try {
    await requireTenantAdmin(tenantId);
    validateDomainId(domainId);
    const domain = await getDomain(tenantId, domainId);
    if (!domain) return NextResponse.json({ error: "Not found" }, { status: 404 });
    
    const records = await getRequiredDnsRecords(domain.normalized_hostname);
    
    const verificationRecord = {
      type: "TXT",
      name: `_storefy-verification.${domain.normalized_hostname}`,
      value: domain.verification_token_hash ? "VERIFICATION_TOKEN_SHOWN_ONLY_ONCE" : "PENDING_VERIFICATION",
      ttl: 300,
    };
    
    return NextResponse.json({
      providerConfigured: domain.provider_reference !== null,
      records: [verificationRecord, ...records],
      verificationChallenge: domain.ownership_status === "pending" ? "CHECK_CHALLENGE_IN_DASHBOARD" : null,
    });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: "Failed to get DNS records" }, { status: 400 });
  }
}
