import { NextRequest, NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/auth/tenant';
import {
  listDocumentationSections,
  createDocumentationSection,
} from '@/lib/resource-center';
import { createDocumentationSectionSchema } from '@/lib/validation/resource-center';
import { handleAuthError } from '@/lib/auth/errors';

export async function GET() {
  try {
    await requireSuperAdmin();

    const sections = await listDocumentationSections(true);

    return NextResponse.json({ sections });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    console.error('Failed to fetch documentation sections:', error);
    return NextResponse.json({ error: 'Failed to fetch documentation sections' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireSuperAdmin();

    const body = await req.json();
    const validated = createDocumentationSectionSchema.safeParse(body);

    if (!validated.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validated.error.flatten() },
        { status: 400 }
      );
    }

    const section = await createDocumentationSection(validated.data);
    return NextResponse.json(section, { status: 201 });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    console.error('Failed to create documentation section:', error);
    return NextResponse.json({ error: 'Failed to create documentation section' }, { status: 500 });
  }
}