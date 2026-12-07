import { NextRequest, NextResponse } from "next/server";
import { requireTenantAdmin } from "@/lib/auth/tenant";
import { handleAuthError } from "@/lib/auth/errors";
import { createServiceClient } from "@/lib/supabase/admin";
import { hashChallenge } from "@/lib/domains/service";

export async function POST(req: NextRequest, { params }: { params: Promise<{ tenantId: string; domainId: string }> }) {
  const { tenantId, domainId } = await params;
  try {
    await requireTenantAdmin(tenantId);
    const { checkRateLimit } = await import("@/lib/domains/rate-limit");
    const rl = await checkRateLimit(tenantId, "domain_rotate", tenantId, 5, 3600);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(rl.retryAfter) } });
    }

    const supabase = createServiceClient();
    const { data: domain } = await supabase
      .from("tenant_domains")
      .select("*")
      .eq("id", domainId)
      .eq("tenant_id", tenantId)
      .maybeSingle();
    if (!domain) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (domain.ownership_status === "verified") {
      return NextResponse.json({ error: "Already verified" }, { status: 400 });
    }
    if (domain.removed_at) {
      return NextResponse.json({ error: "Removed domain" }, { status: 400 });
    }

    const challenge = crypto.randomUUID();
    const hash = await hashChallenge(challenge);
    const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    await supabase
      .from("tenant_domains")
      .update({
        verification_token_hash: hash,
        verification_expires_at: expires,
        ownership_status: "pending",
      })
      .eq("id", domainId);

    return NextResponse.json({ verificationChallenge: challenge, expiresAt: expires });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
