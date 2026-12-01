import { NextResponse } from 'next/server';
import { requireTenantAdmin } from '@/lib/auth/tenant';
import { handleAuthError } from '@/lib/auth/errors';
import { createClient } from '@/lib/supabase/server';
import { parseStorefrontThemeConfig } from '@/lib/storefront/themes';
import { getApprovedThemesForPlan, isThemeApprovedForPlan, isTenantInternal } from '@/lib/storefront/theme-config';

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ tenantId: string }> },
) {
  try {
    const { tenantId } = await params;
    await requireTenantAdmin(tenantId);

    const supabase = await createClient();

    // Validate plan entitlement before publishing
    const { data: subscription, error: subError } = await supabase
      .from('subscriptions')
      .select('plan_id')
      .eq('tenant_id', tenantId)
      .in('status', ['active', 'trialing', 'past_due', 'suspended', 'canceled', 'expired'])
      .order('current_period_end', { ascending: false })
      .limit(1)
      .maybeSingle();

    let planName: string | undefined;
    if (!subError && subscription && subscription.plan_id) {
      const { data: plan, error: planError } = await supabase
        .from('plans')
        .select('name')
        .eq('id', subscription.plan_id)
        .single();
      if (!planError && plan) {
        planName = plan.name;
      }
    }

    if (!planName) {
      const { data: tenant, error: tenantError } = await supabase
        .from('tenants')
        .select('plan_id, plan:plans!plan_id(*)')
        .eq('id', tenantId)
        .single();
      if (!tenantError && tenant && tenant.plan && tenant.plan.length > 0) {
        planName = tenant.plan[0].name;
      }
    }

    // Get the current draft config to check the theme_id
    const { data: draft, error: draftError } = await supabase
      .from('tenant_storefront_configs')
      .select('draft_config')
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (draftError || !draft?.draft_config) {
      throw new Error('No draft configuration found. Please select a theme first.');
    }

    const draftConfig = parseStorefrontThemeConfig(draft.draft_config, tenantId);

// Internal tenant entitlement bypass: is_internal tenants receive all 8 themes
  const isInternal = await isTenantInternal(tenantId);
  if (!isInternal && planName && !isThemeApprovedForPlan(draftConfig.theme_id, planName)) {
    return NextResponse.json(
      { error: `Theme ${draftConfig.theme_id} is not approved for ${planName} plan.` },
      { status: 403 }
    );
  }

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
