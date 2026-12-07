import { NextRequest, NextResponse } from 'next/server';
export const dynamic = "force-dynamic";

function json(data: unknown, init?: ResponseInit) {
  const res = NextResponse.json(data, init);
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}
import { createServiceClient } from '@/lib/supabase/admin';
import { getTenantBySlug } from '@/lib/storefront';
import { checkoutRequestSchema } from '@/lib/validation/checkout';
import { upsertCustomerFromOrder } from '@/lib/customers';
import { getDistrictKey } from '@/lib/delivery/locations';
import { sendNotification } from '@/lib/notifications';
import { checkRateLimit, recordRateLimit } from '@/lib/rate-limit';
import { getCurrencySymbol } from '@/lib/currency';

async function getAuthoritativeOrderLimit(
  supabase: ReturnType<typeof createServiceClient>,
  tenantId: string
): Promise<number> {
  const now = new Date().toISOString();

  // First try to get the order limit from the tenant's active, entitled subscription.
  // Only subscriptions with status granting order entitlement are considered:
  // - active: fully paid, current period valid
  // - trialing: trial period active
  // - past_due: payment failed but grace period may apply; entitlement continues until period end
  // Suspended, canceled, expired subscriptions do NOT grant order entitlement and fall back to tenant plan.
  // NOTE: deriveSubscriptionState indicates canceled retains access until period_end, but
  // SUBSCRIPTION_VERIFICATION.md and platform suspension logic treat canceled as non-entitled.
  // This conflict is documented; checkout follows the verification document.
  const { data: subscription, error: subError } = await supabase
    .from('subscriptions')
    .select('plan_id, current_period_end')
    .eq('tenant_id', tenantId)
    .in('status', ['active', 'trialing', 'past_due'])
    .gt('current_period_end', now)
    .order('current_period_end', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (subError) {
    throw new Error(`Failed to load subscription: ${subError.message}`);
  }

  // An eligible subscription exists; it is the authoritative entitlement record.
  // Do NOT fall back to tenant.plan_id if this subscription is malformed.
  if (subscription) {
    if (!subscription.plan_id) {
      throw new Error('Eligible subscription missing plan_id');
    }

    const { data: plan, error: planError } = await supabase
      .from('plans')
      .select('order_limit')
      .eq('id', subscription.plan_id)
      .eq('is_active', true)
      .maybeSingle();

    if (planError) {
      throw new Error(`Failed to load subscription plan: ${planError.message}`);
    }

    if (!plan) {
      throw new Error('Subscription plan not found');
    }

    if (typeof plan.order_limit !== 'number') {
      throw new Error('Invalid subscription plan order_limit');
    }

    return plan.order_limit;
  }

  // Fallback to tenant's plan_id ONLY when no eligible subscription exists.
  const { data: tenant, error: tenantError } = await supabase
    .from('tenants')
    .select('plan_id')
    .eq('id', tenantId)
    .eq('is_active', true)
    .maybeSingle();

  if (tenantError) {
    throw new Error(`Failed to load tenant plan: ${tenantError.message}`);
  }

  if (!tenant) {
    throw new Error('Tenant not found');
  }

  if (!tenant.plan_id) {
    throw new Error('Tenant plan not found');
  }

  const { data: plan, error: planError } = await supabase
    .from('plans')
    .select('order_limit')
    .eq('id', tenant.plan_id)
    .eq('is_active', true)
    .maybeSingle();

  if (planError) {
    throw new Error(`Failed to load tenant plan: ${planError.message}`);
  }

  if (!plan) {
    throw new Error('Tenant plan not found');
  }

  if (typeof plan.order_limit !== 'number') {
    throw new Error('Invalid tenant plan order_limit');
  }

  return plan.order_limit;
}

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
    const checkoutLimit = await checkRateLimit(`checkout:${ip}`, 'checkout', null, 5, 3600);
    if (!checkoutLimit.allowed) {
      return json(
        { error: 'Too many checkout attempts. Please try again later.' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const validated = checkoutRequestSchema.safeParse(body);

    if (!validated.success) {
      return json(
        { error: 'Validation failed', details: validated.error.flatten() },
        { status: 400 }
      );
    }

    const { tenantSlug, items, customer } = validated.data;

    const tenant = await getTenantBySlug(tenantSlug);
    if (!tenant) {
      return json({ error: 'Store not found' }, { status: 404 });
    }

    const supabase = createServiceClient();

    let orderLimit: number;
    try {
      orderLimit = await getAuthoritativeOrderLimit(supabase, tenant.id);
    } catch (err) {
      return json(
        { error: err instanceof Error ? err.message : 'Failed to resolve plan entitlement' },
        { status: 403 }
      );
    }

    if (orderLimit !== -1) {
      const { count, error: countError } = await supabase
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', tenant.id);

      if (countError) {
        return json({ error: 'Failed to check order limit' }, { status: 500 });
      }

      if ((count ?? 0) >= orderLimit) {
        return json(
          {
            error: `Order limit reached: your current plan allows up to ${orderLimit} orders.`,
          },
          { status: 403 }
        );
      }
    }

    const productIds = items.map((i) => i.productId);
    const { data: products, error: productsError } = await supabase
      .from('products')
      .select('id, name, price, currency, stock_status, is_active, is_archived, tenant_id')
      .in('id', productIds)
      .eq('tenant_id', tenant.id);

    if (productsError) {
      return json({ error: 'Failed to validate products' }, { status: 500 });
    }

    const productMap = new Map(products.map((p) => [p.id, p]));

    for (const item of items) {
      const product = productMap.get(item.productId);

      if (!product) {
        return json(
          { error: 'One or more products are no longer available' },
          { status: 400 }
        );
      }

      if (!product.is_active || product.is_archived) {
        return json(
          { error: `${product.name} is no longer available` },
          { status: 400 }
        );
      }

      if (product.stock_status === 'out_of_stock') {
        return json(
          { error: `${product.name} is out of stock` },
          { status: 400 }
        );
      }
    }

    let subtotal = 0;
    const orderItems = items.map((item) => {
      const product = productMap.get(item.productId)!;
      const itemTotal = product.price * item.quantity;
      subtotal += itemTotal;

      return {
        tenant_id: tenant.id,
        product_id: product.id,
        product_name_snapshot: product.name,
        product_price: product.price,
        weight: 0,
        quantity: item.quantity,
        item_total: itemTotal,
      };
    });

    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substring(2, 8).toUpperCase();
    const orderNumber = `ORD-${timestamp}-${random}`;

    // Resolve delivery charge server-side from tenant settings
    const { data: deliverySettings } = await supabase
      .from('tenant_delivery_settings')
      .select('inside_city_charge, nearby_charge, outside_city_charge, city_location, nearby_locations, currency')
      .eq('tenant_id', tenant.id)
      .maybeSingle();

    const rawDistrict = customer.district.trim();
    const customerDistrictKey = getDistrictKey(rawDistrict);
    let deliveryZone = 'outside_city';
    let deliveryCharge = 0;
    if (deliverySettings) {
      const city = (deliverySettings.city_location || '').trim().toLowerCase();
      const nearby = (deliverySettings.nearby_locations || []).map((x: string) => x.trim().toLowerCase());
      const matchesCity = customerDistrictKey
        ? customerDistrictKey === city
        : rawDistrict.toLowerCase() === city;
      if (city && matchesCity) {
        deliveryZone = 'inside_city';
        deliveryCharge = Number(deliverySettings.inside_city_charge) || 0;
      } else {
        const matchesNearby = customerDistrictKey
          ? nearby.includes(customerDistrictKey)
          : nearby.includes(rawDistrict.toLowerCase());
        if (matchesNearby) {
          deliveryZone = 'nearby';
          deliveryCharge = Number(deliverySettings.nearby_charge) || 0;
        } else {
          deliveryZone = 'outside_city';
          deliveryCharge = Number(deliverySettings.outside_city_charge) || 0;
        }
      }
    } else {
      // missing config -> block order
      return json({ error: 'Delivery configuration is not set for this store' }, { status: 400 });
    }

    const deliveryCurrency = deliverySettings?.currency || 
      (tenant.settings as Record<string, unknown> | null)?.currency as string | undefined || 
      'BDT';

    const email = typeof customer.email === 'string' && customer.email.trim() !== '' ? customer.email.trim() : null;
    const notes = typeof customer.notes === 'string' && customer.notes.trim() !== '' ? customer.notes.trim() : null;
    const finalNotes = email && notes ? `${notes}\nEmail: ${email}` : email || notes || null;

    let customerId: string | null = null;
    try {
      const resolvedCustomer = await upsertCustomerFromOrder(tenant.id, {
        name: customer.name,
        phone: customer.phone,
        email: customer.email,
        address: customer.deliveryAddress,
        district: customer.district,
        notes: customer.notes,
      }, supabase);
      customerId = resolvedCustomer.id;
    } catch (customerError) {
      console.error('Customer resolution error:', customerError);
      return json({ error: 'Failed to process customer information' }, { status: 500 });
    }

    const insertPayload: Record<string, unknown> = {
      tenant_id: tenant.id,
      order_number: orderNumber,
      customer_name: customer.name.trim(),
      phone_number: customer.phone.trim(),
      district: customer.district.trim(),
      delivery_address: customer.deliveryAddress.trim(),
      subtotal,
      delivery_charge: deliveryCharge,
      delivery_zone: deliveryZone,
      payment_method: 'pending',
      payment_status: 'pending',
      order_status: 'pending',
      customer_id: customerId,
      notes: finalNotes,
    };

    if (email) {
      insertPayload.customer_email = email;
    }

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .insert(insertPayload)
      .select()
      .single();

    if (orderError) {
      console.error('Order creation error:', orderError);
      return json({ error: 'Failed to create order' }, { status: 500 });
    }

    const orderItemsWithOrderId = orderItems.map((item) => ({
      ...item,
      order_id: order.id,
    }));

    const { error: itemsError } = await supabase.from('order_items').insert(orderItemsWithOrderId);

    if (itemsError) {
      console.error('Order items creation error:', itemsError);
      return json({ error: 'Failed to create order items' }, { status: 500 });
    }

    const currencySymbol = getCurrencySymbol(deliveryCurrency);

    if (order.customer_email) {
      sendNotification({
        type: 'order.created',
        tenantId: tenant.id,
        recipientEmail: order.customer_email,
        data: {
          orderNumber: order.order_number,
          customerName: order.customer_name,
          items: orderItems.map((item) => ({
            productName: item.product_name_snapshot,
            quantity: item.quantity,
            itemTotal: Number(item.item_total),
          })),
          subtotal: Number(subtotal),
          deliveryCharge: Number(order.delivery_charge),
          total: Number(subtotal) + Number(order.delivery_charge),
          district: order.district,
          deliveryAddress: order.delivery_address,
          phoneNumber: order.phone_number,
          storeName: tenant.name,
        },
      }).catch(() => {});
    }

    try {
      const { createNotificationsForTenantMembers } = await import('@/lib/notifications/in-app');
      await createNotificationsForTenantMembers({
        tenantId: tenant.id,
        type: 'order.created',
        title: 'New Order',
        message: `New order from ${order.customer_name} — ${currencySymbol}${Number(order.subtotal).toFixed(2)}`,
        targetType: 'order',
        targetId: order.id,
      });
    } catch {
      // notification failure should not break checkout
    }

    await recordRateLimit(`checkout:${ip}`, 'checkout', null);

    return json(
      {
        success: true,
        orderId: order.id,
        orderNumber: order.order_number,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Checkout error:', error);
    return json({ error: 'Internal server error' }, { status: 500 });
  }
}
