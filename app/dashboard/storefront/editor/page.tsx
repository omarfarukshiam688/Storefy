import { getTenantContext } from '@/lib/auth/tenant';
import { StorefrontThemeEditor } from '@/components/storefront/theme-editor';
import { STOREFRONT_THEMES, type StorefrontThemeId } from '@/lib/storefront/themes';

interface EditorPageProps {
  searchParams: Promise<{ theme?: string }>;
}

export default async function StorefrontThemeEditorPage({ searchParams }: EditorPageProps) {
  const context = await getTenantContext();
  if (!context.activeTenant) return <p className="text-sm text-muted-foreground">No active store selected.</p>;
  if (context.role !== 'tenant_admin') return <p className="text-sm text-destructive">Only store administrators can edit the storefront.</p>;
  const { theme: themeParam } = await searchParams;
  const initialTheme = themeParam && STOREFRONT_THEMES.some((t) => t.id === themeParam) ? (themeParam as StorefrontThemeId) : undefined;
  return <StorefrontThemeEditor tenantId={context.activeTenant.id} tenantSlug={context.activeTenant.slug} initialTheme={initialTheme} />;
}
