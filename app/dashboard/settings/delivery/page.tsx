import { getTenantContext } from '@/lib/auth/tenant';
import { getDeliverySettings } from '@/lib/delivery';
import { DeliverySettingsForm } from '@/components/admin/delivery-settings-form';

export default async function DeliverySettingsPage() {
  const context = await getTenantContext();

  if (!context.activeTenant) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight mb-4">
            Delivery settings
          </h1>
          <p className="text-muted-foreground">
            No active store selected. Please select or create a store first.
          </p>
        </div>
      </div>
    );
  }

  if (context.role !== 'tenant_admin') {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight mb-4">
            Delivery settings
          </h1>
          <p className="text-destructive">
            Only store administrators can configure delivery settings.
          </p>
        </div>
      </div>
    );
  }

  const settings = await getDeliverySettings(context.activeTenant.id);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight mb-2">
          Delivery settings
        </h1>
        <p className="text-muted-foreground">
          Configure delivery charges for your store. Customers see these at
          checkout based on their delivery destination.
        </p>
      </div>

      <div className="rounded-xl border border-border/80 bg-white/70 shadow-sm shadow-black/[0.02] backdrop-blur-sm p-6 lg:p-8">
        <DeliverySettingsForm
          tenantId={context.activeTenant.id}
          initialSettings={settings}
        />
      </div>
    </div>
  );
}
