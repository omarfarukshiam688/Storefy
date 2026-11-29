import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireTenantAdmin } from '@/lib/auth/tenant';
import { handleAuthError } from '@/lib/auth/errors';
import { getOrCreateThemeDraft, isKnownTheme, saveThemeDraft } from '@/lib/storefront/theme-config';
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

    const requestedTheme = new URL(request.url).searchParams.get('theme_id');
    if (requestedTheme && !themeIdSchema.safeParse(requestedTheme).success) {
      return NextResponse.json({ error: 'Unsupported storefront theme' }, { status: 400 });
    }

    const config = await getOrCreateThemeDraft(
      tenantId,
      isKnownTheme(requestedTheme) ? requestedTheme : undefined,
    );
    return NextResponse.json({ config });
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
