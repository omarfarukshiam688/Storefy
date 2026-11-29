import { NextResponse } from 'next/server';
import { requireTenantAdmin } from '@/lib/auth/tenant';
import { handleAuthError } from '@/lib/auth/errors';
import { createClient } from '@/lib/supabase/server';
import { parseStorefrontThemeConfig } from '@/lib/storefront/themes';

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ tenantId: string }> },
) {
  try {
    const { tenantId } = await params;
    await requireTenantAdmin(tenantId);

    const supabase = await createClient();
    const { data, error } = await supabase.rpc('publish_tenant_storefront_config', {
      p_tenant_id: tenantId,
    });
    if (error) throw new Error(`Publish failed: ${error.message}`);

    const config = parseStorefrontThemeConfig(data, tenantId);
    return NextResponse.json({ success: true, config });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    console.error('Storefront theme publish error:', error);
    return NextResponse.json({ error: 'Failed to publish storefront draft' }, { status: 500 });
  }
}
