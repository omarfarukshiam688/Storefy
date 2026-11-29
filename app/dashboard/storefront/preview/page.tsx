import { getTenantContext, requireTenantAdmin } from '@/lib/auth/tenant';
import { getOrCreateThemeDraft } from '@/lib/storefront/theme-config';
import { getStoreLogoUrl } from '@/lib/storefront';
import { ThemeHome } from '@/components/storefront/theme-home';
import { StorefrontClientWrapper } from '@/components/storefront/storefront-client-wrapper';
import { ThemePreviewActions } from '@/components/storefront/theme-preview-actions';
import { STOREFRONT_THEMES, type StorefrontThemeId, type StorefrontThemeConfig, createDefaultThemeConfig } from '@/lib/storefront/themes';

interface PreviewPageProps {
  searchParams: Promise<{ theme?: string }>;
}

export default async function StorefrontThemePreviewPage({ searchParams }: PreviewPageProps) {
  const context = await getTenantContext();
  const tenant = context.activeTenant;
  if (!tenant) return <p className="text-sm text-muted-foreground">No active store selected.</p>;
  if (context.role !== 'tenant_admin') return <p className="text-sm text-destructive">Only store administrators can preview this draft.</p>;

  await requireTenantAdmin(tenant.id);

  const { theme: themeParam } = await searchParams;
  const requestedTheme = themeParam && STOREFRONT_THEMES.some((t) => t.id === themeParam) ? (themeParam as StorefrontThemeId) : null;

  let config: StorefrontThemeConfig;
  if (requestedTheme) {
    const draft = await getOrCreateThemeDraft(tenant.id);
    config = createDefaultThemeConfig(
      requestedTheme,
      (tenant.settings ?? {}) as Record<string, unknown>,
      [],
      {}
    );
    config.branding.primary_color = draft.branding.primary_color;
    config.branding.logo_path = draft.branding.logo_path;
    config.branding.favicon_path = draft.branding.favicon_path;
    config.contact = draft.contact;
  } else {
    config = await getOrCreateThemeDraft(tenant.id);
  }

  const logoUrl = await getStoreLogoUrl(config.branding.logo_path);

  // Determine back URL based on whether we're previewing a specific theme (from picker) or the draft (from editor)
  const backUrl = requestedTheme ? '/dashboard/storefront/themes' : '/dashboard/storefront/editor';

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-semibold text-slate-950">Private storefront preview</h1>
          <p className="text-sm text-slate-600">Only you can view this draft. Publishing makes it public.</p>
        </div>
        <ThemePreviewActions tenantId={tenant.id} backUrl={backUrl} />
      </div>
      <div className="overflow-hidden rounded-xl border bg-white">
        <StorefrontClientWrapper
          tenantId={tenant.id}
          tenantSlug={tenant.slug}
          storeName={tenant.name}
          logoUrl={logoUrl}
          primaryColor={config.branding.primary_color}
          tenant={tenant}
          themeId={config.theme_id}
          themeConfig={config}
          readOnly
        >
          <ThemeHome tenant={tenant} config={config} preview />
        </StorefrontClientWrapper>
      </div>
    </div>
  );
}
