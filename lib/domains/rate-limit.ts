import { createServiceClient } from "@/lib/supabase/admin";

export async function checkRateLimit(identifier: string, action: string, tenantId: string, max: number, windowSec: number) {
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("check_rate_limit", {
    p_identifier: identifier,
    p_action: action,
    p_tenant_id: tenantId,
    p_max_requests: max,
    p_window_seconds: windowSec,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return { allowed: !!row?.allowed, retryAfter: row?.retry_after ?? 0 };
}
