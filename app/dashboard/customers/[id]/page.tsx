import { redirect } from 'next/navigation';
import { getTenantContext } from '@/lib/auth/tenant';
import { getCustomer, getCustomerStats, getCustomerOrders } from '@/lib/customers';
import { CustomerDetailPageClient } from '@/components/admin/customer-detail-page-client';

interface CustomerDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function CustomerDetailPage({ params }: CustomerDetailPageProps) {
  const context = await getTenantContext();

  if (!context.activeTenant) {
    redirect('/dashboard/onboarding');
  }

  const tenant = context.activeTenant;
  const { id } = await params;
  const customer = await getCustomer(tenant.id, id);
  const stats = await getCustomerStats(tenant.id, id);
  const ordersResult = await getCustomerOrders(tenant.id, id, { page: 1, page_size: 10 });
  const tenantCurrency = (tenant.settings as Record<string, unknown> | null)?.currency as string | undefined || 'BDT';

  return (
    <CustomerDetailPageClient
      customer={customer}
      stats={stats}
      orders={ordersResult.orders}
      tenantCurrency={tenantCurrency}
    />
  );
}
