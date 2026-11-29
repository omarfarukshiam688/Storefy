import { getTenantContext } from '@/lib/auth/tenant';
import { StorefrontThemePicker } from '@/components/storefront/theme-picker';

export default async function StorefrontThemesPage() {
  const context = await getTenantContext();
  if (!context.activeTenant) return <p className="text-sm text-muted-foreground">No active store selected.</p>;
  if (context.role !== 'tenant_admin') return <p className="text-sm text-destructive">Only store administrators can change themes.</p>;
  return <StorefrontThemePicker tenantId={context.activeTenant.id} />;
}
