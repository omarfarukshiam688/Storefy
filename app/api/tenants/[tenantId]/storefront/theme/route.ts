import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { requireTenantAdmin } from '@/lib/auth/tenant';
import { handleAuthError } from '@/lib/auth/errors';
import { getOrCreateThemeDraft, isKnownTheme, saveThemeDraft, getApprovedThemesForPlan, isThemeApprovedForPlan, isTenantInternal, type StorefrontThemeId } from '@/lib/storefront/theme-config';
import { STOREFRONT_THEMES } from '@/lib/storefront/themes';

const saveRequestSchema = z.object({ config: z.unknown() }).strict();
const themeIdSchema = z.enum(STOREFRONT_THEMES.map((theme) => theme.id) as [string, ...string[]]);

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ tenantId: string }> },
) {
  try {
    const { tenantId } = await params;
    await requireTenantAdmin(tenantId);

    const supabase = await createClient();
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

    // Internal tenant entitlement: is_internal tenants receive all 8 themes
    const isInternal = await isTenantInternal(tenantId);
    const approvedThemes = isInternal
      ? STOREFRONT_THEMES.map((theme) => theme.id)
      : planName
      ? getApprovedThemesForPlan(planName)
      : ['hearth-table', 'mode-atelier'];

    const requestedTheme = new URL(request.url).searchParams.get('theme_id');
    if (requestedTheme && !themeIdSchema.safeParse(requestedTheme).success) {
      return NextResponse.json({ error: 'Unsupported storefront theme' }, { status: 400 });
    }

    const config = await getOrCreateThemeDraft(tenantId, isKnownTheme(requestedTheme) ? requestedTheme : undefined);
    return NextResponse.json({ config, approvedThemes });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    console.error('Storefront theme draft fetch error:', error);
    return NextResponse.json({ error: 'Failed to load storefront draft' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ tenantId: string }> },
) {
  try {
    const { tenantId } = await params;
    await requireTenantAdmin(tenantId);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
    }

    const parsedBody = saveRequestSchema.safeParse(body);
    if (!parsedBody.success) {
      return NextResponse.json({ error: 'Invalid storefront draft', details: parsedBody.error.flatten() }, { status: 400 });
    }

    const config = await saveThemeDraft(tenantId, parsedBody.data.config);

    // Validate plan entitlement: ensure the theme being saved is approved for the tenant's plan
    const supabase = await createClient();
    let planName: string | undefined;

    const { data: subscription, error: subError } = await supabase
      .from('subscriptions')
      .select('plan_id')
      .eq('tenant_id', tenantId)
      .in('status', ['active', 'trialing', 'past_due', 'suspended', 'canceled', 'expired'])
      .order('current_period_end', { ascending: false })
      .limit(1)
      .maybeSingle();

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

    if (planName && !isThemeApprovedForPlan(config.theme_id, planName)) {
      return NextResponse.json(
        { error: `Theme ${config.theme_id} is not approved for ${planName} plan. You have access to: ${getApprovedThemesForPlan(planName).join(', ')}` },
        { status: 403 }
      );
    }

    return NextResponse.json({ config });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid storefront draft', details: error.flatten() }, { status: 400 });
    }
    if (error instanceof Error && /(?:Image path|Branding image path) must belong/.test(error.message)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Storefront theme draft save error:', error);
    return NextResponse.json({ error: 'Failed to save storefront draft' }, { status: 500 });
  }
}
