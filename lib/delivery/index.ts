import { createClient } from '@/lib/supabase/server';

export interface DeliverySettings {
  tenant_id: string;
  inside_city_charge: number;
  nearby_charge: number;
  outside_city_charge: number;
  city_location: string | null;
  nearby_locations: string[];
  currency: string;
  updated_at: string;
}

export interface DeliverySettingsInput {
  city_location: string | null;
  inside_city_charge: number;
  nearby_charge: number;
  outside_city_charge: number;
  nearby_locations: string[];
  currency: string;
}

function toSettingsInput(data: DeliverySettingsInput): DeliverySettingsInput {
  return {
    city_location: data.city_location ? data.city_location.trim() : null,
    inside_city_charge: Number(data.inside_city_charge) || 0,
    nearby_charge: Number(data.nearby_charge) || 0,
    outside_city_charge: Number(data.outside_city_charge) || 0,
    nearby_locations: Array.from(new Set((data.nearby_locations ?? []).filter(Boolean))),
    currency: data.currency || 'BDT',
  };
}

export async function getDeliverySettings(tenantId: string): Promise<DeliverySettings | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('tenant_delivery_settings')
    .select('tenant_id, inside_city_charge, nearby_charge, outside_city_charge, city_location, nearby_locations, currency, updated_at')
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to fetch delivery settings: ${error.message}`);
  }

  return data as DeliverySettings | null;
}

export async function upsertDeliverySettings(
  tenantId: string,
  data: DeliverySettingsInput
): Promise<DeliverySettings> {
  const supabase = await createClient();

  const payload = toSettingsInput(data);

  const { data: settings, error } = await supabase
    .from('tenant_delivery_settings')
    .upsert(
      {
        tenant_id: tenantId,
        ...payload,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'tenant_id' }
    )
    .select()
    .single();

  if (error || !settings) {
    throw new Error(`Failed to save delivery settings: ${error?.message ?? 'Unknown error'}`);
  }

  return settings as DeliverySettings;
}
