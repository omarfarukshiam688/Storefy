import { getTenantContext } from '@/lib/auth/tenant';
import { StorefrontThemeEditor } from '@/components/storefront/theme-editor';

export default async function StorefrontThemeEditorPage() {
  const context = await getTenantContext();
  if (!context.activeTenant) return <p className="text-sm text-muted-foreground">No active store selected.</p>;
  if (context.role !== 'tenant_admin') return <p className="text-sm text-destructive">Only store administrators can edit the storefront.</p>;
  return <StorefrontThemeEditor tenantId={context.activeTenant.id} tenantSlug={context.activeTenant.slug} />;
}
