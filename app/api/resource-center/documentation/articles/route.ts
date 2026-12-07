import { NextRequest, NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/auth/tenant';
import { listDocumentationPages, createDocumentationPage } from '@/lib/resource-center';
import { createDocumentationPageSchema } from '@/lib/validation/resource-center';
import { handleAuthError } from '@/lib/auth/errors';

export async function GET(req: NextRequest) {
  try {
    await requireSuperAdmin();

    const categoryId = req.nextUrl.searchParams.get('category_id') ?? undefined;
    const includeUnpublished = req.nextUrl.searchParams.get('include_unpublished') === 'true';

    const pages = await listDocumentationPages(categoryId, includeUnpublished);

    return NextResponse.json({ pages });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    console.error('Failed to fetch documentation pages:', error);
    return NextResponse.json({ error: 'Failed to fetch documentation pages' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireSuperAdmin();

    const body = await req.json();
    const validated = createDocumentationPageSchema.safeParse(body);

    if (!validated.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validated.error.flatten() },
        { status: 400 }
      );
    }

    const page = await createDocumentationPage(validated.data);
    return NextResponse.json(page, { status: 201 });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    console.error('Failed to create documentation page:', error);
    return NextResponse.json({ error: 'Failed to create documentation page' }, { status: 500 });
  }
}