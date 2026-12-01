import { NextRequest, NextResponse } from 'next/server';
import { createTenantSchema } from '@/lib/validation/tenant';
import { createTenantForUser, isSlugAvailable } from '@/lib/tenants';
import { getAuthUser } from '@/lib/auth/session';
import { requireSuperAdmin } from '@/lib/auth/tenant';
import { sendPlatformTelegram } from '@/lib/notifications/telegram';
import { createClient } from '@/lib/supabase/server';
import { getOrCreateThemeDraft } from '@/lib/storefront/theme-config';
import { isKnownTheme, STOREFRONT_DEFAULT_THEME } from '@/lib/storefront/theme-config';

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser();

    // Parse request body
    const body = await req.json();
    const validated = createTenantSchema.safeParse(body);

    if (!validated.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validated.error.flatten() },
        { status: 400 }
      );
    }

    // Check if slug is available
    const slugAvailable = await isSlugAvailable(validated.data.slug);
    if (!slugAvailable) {
      return NextResponse.json(
        { error: 'Slug is already taken. Please choose another.' },
        { status: 409 }
      );
    }

    // Resolve plan_id server-side: ordinary users always get STARTER;
    // only super-admins may assign a client-supplied plan.
    const supabase = await createClient();

    const { data: starterPlan } = await supabase
      .from('plans')
      .select('id')
      .eq('name', 'STARTER')
      .eq('is_active', true)
      .maybeSingle();

    if (!starterPlan) {
      return NextResponse.json(
        { error: 'STARTER plan is not available' },
        { status: 500 }
      );
    }

    let isAdmin = false;
    try {
      await requireSuperAdmin();
      isAdmin = true;
    } catch {
      isAdmin = false;
    }

    let planId = starterPlan.id;
    if (isAdmin && validated.data.plan_id) {
      const { data: targetPlan } = await supabase
        .from('plans')
        .select('id')
        .eq('id', validated.data.plan_id)
        .eq('is_active', true)
        .maybeSingle();
      if (targetPlan) {
        planId = validated.data.plan_id;
      }
    }

    // Create the tenant
    const tenant = await createTenantForUser(
      user.id,
      validated.data.name,
      validated.data.slug,
      planId
    );

    try {
      await getOrCreateThemeDraft(
        tenant.id,
        isKnownTheme(validated.data.theme_id) ? validated.data.theme_id : STOREFRONT_DEFAULT_THEME,
      );
    } catch (themeError) {
      console.error('Initial storefront draft setup failed:', themeError);
    }

    sendPlatformTelegram({
      type: 'tenant.created',
      data: {
        tenantId: tenant.id,
        tenantName: tenant.name,
        tenantSlug: tenant.slug,
        ownerEmail: user.email,
        timestamp: new Date().toISOString(),
      },
    }).catch(() => {});

    return NextResponse.json(
      {
        success: true,
        tenant: {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Tenant creation error:', error);
    return NextResponse.json(
      { error: 'Failed to create tenant' },
      { status: 500 }
    );
  }
}
