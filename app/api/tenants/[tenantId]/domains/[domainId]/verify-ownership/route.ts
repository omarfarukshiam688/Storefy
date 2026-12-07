import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { requireTenantAdmin } from "@/lib/auth/tenant";
import { handleAuthError } from "@/lib/auth/errors";
import { createServiceClient } from "@/lib/supabase/admin";
import { hashChallenge } from "@/lib/domains/service";

export async function POST(req: NextRequest, { params }: { params: Promise<{ tenantId: string; domainId: string }> }) {
  const { tenantId, domainId } = await params;
  try {
    await requireTenantAdmin(tenantId);
    const { checkRateLimit } = await import("@/lib/domains/rate-limit");
    const rl = await checkRateLimit(tenantId, "domain_verify", tenantId, 5, 300);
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

    if (domain.verification_expires_at && new Date(domain.verification_expires_at) < new Date()) {
      await supabase.from("tenant_domains").update({ ownership_status: "expired" }).eq("id", domainId);
      return NextResponse.json({ status: "expired" }, { status: 200 });
    }
    if (domain.ownership_status === "verified") {
      return NextResponse.json({ status: "verified" });
    }

    const dns = await import("node:dns/promises");
    let txts: string[][] = [];
    try {
      txts = await dns.resolveTxt(`_storefy-verification.${domain.normalized_hostname}`);
    } catch {
      txts = [];
    }
    const flat = txts.map((t) => t.join("")).join(" ").trim();
    const hashed = flat ? await hashChallenge(flat) : "";
    const verified =
      !!domain.verification_token_hash &&
      hashed.length === domain.verification_token_hash.length &&
      timingSafeEqual(Buffer.from(hashed, "hex"), Buffer.from(domain.verification_token_hash, "hex"));

    if (verified) {
      await supabase
        .from("tenant_domains")
        .update({ ownership_status: "verified", verified_at: new Date().toISOString(), verification_token_hash: null })
        .eq("id", domainId);
    }
    return NextResponse.json({ status: verified ? "verified" : "pending" });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
