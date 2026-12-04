import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/admin';
import { getTenantBySlug } from '@/lib/storefront';
import { getDistrictKey } from '@/lib/delivery/locations';
import { checkRateLimit, recordRateLimit } from '@/lib/rate-limit';

interface DeliveryQuoteResponse {
  deliveryCharge: number;
  deliveryZone: 'inside_city' | 'nearby' | 'outside_city';
  zoneLabel: string;
  currency: string;
}

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
    const rateLimit = await checkRateLimit(`delivery-quote:${ip}`, 'checkout', null, 30, 60);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please try again later.' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const { tenantSlug, district } = body;

    if (!tenantSlug || typeof tenantSlug !== 'string') {
      return NextResponse.json({ error: 'tenantSlug is required' }, { status: 400 });
    }

    if (!district || typeof district !== 'string') {
      return NextResponse.json({ error: 'district is required' }, { status: 400 });
    }

    const tenant = await getTenantBySlug(tenantSlug);
    if (!tenant) {
      return NextResponse.json({ error: 'Store not found' }, { status: 404 });
    }

    const supabase = createServiceClient();

    const { data: deliverySettings } = await supabase
      .from('tenant_delivery_settings')
      .select('inside_city_charge, nearby_charge, outside_city_charge, city_location, nearby_locations, currency')
      .eq('tenant_id', tenant.id)
      .maybeSingle();

    const rawDistrict = district.trim();
    const customerDistrictKey = getDistrictKey(rawDistrict);

    let deliveryZone: 'inside_city' | 'nearby' | 'outside_city' = 'outside_city';
    let deliveryCharge = 0;
    let zoneLabel = 'Outside City';

    if (deliverySettings) {
      const city = (deliverySettings.city_location || '').trim().toLowerCase();
      const nearby = (deliverySettings.nearby_locations || []).map((x: string) => x.trim().toLowerCase());
      const matchesCity = customerDistrictKey
        ? customerDistrictKey === city
        : rawDistrict.toLowerCase() === city;

      if (city && matchesCity) {
        deliveryZone = 'inside_city';
        deliveryCharge = Number(deliverySettings.inside_city_charge) || 0;
        zoneLabel = 'Inside City';
      } else {
        const matchesNearby = customerDistrictKey
          ? nearby.includes(customerDistrictKey)
          : nearby.includes(rawDistrict.toLowerCase());
        if (matchesNearby) {
          deliveryZone = 'nearby';
          deliveryCharge = Number(deliverySettings.nearby_charge) || 0;
          zoneLabel = 'Nearby Areas';
        } else {
          deliveryZone = 'outside_city';
          deliveryCharge = Number(deliverySettings.outside_city_charge) || 0;
          zoneLabel = 'Outside City';
        }
      }
    } else {
      return NextResponse.json({ error: 'Delivery configuration is not set for this store' }, { status: 400 });
    }

    await recordRateLimit(`delivery-quote:${ip}`, 'checkout', null);

    // Use currency from delivery settings, fallback to tenant settings, then BDT
    const deliveryCurrency = deliverySettings?.currency || 
      (tenant.settings as Record<string, unknown> | null)?.currency as string | undefined || 
      'BDT';

    return NextResponse.json<DeliveryQuoteResponse>({
      deliveryCharge,
      deliveryZone,
      zoneLabel,
      currency: deliveryCurrency,
    });
  } catch (error) {
    console.error('Delivery quote error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}