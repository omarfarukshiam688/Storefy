import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/admin';
import { createDefaultThemeConfig, isStorefrontThemeId, parseStorefrontThemeConfig, switchStorefrontTheme, type StorefrontThemeConfig, type StorefrontThemeId } from './themes';
import type { StorefrontSectionKey, TenantStorefrontSection } from '@/types';

export async function getOrCreateThemeDraft(
  tenantId: string,
  requestedTheme?: StorefrontThemeId,
): Promise<StorefrontThemeConfig> {
  // Requires caller to have verified tenant admin access via requireTenantAdmin()
  // before calling this function. Uses service client for tenant_storefront_configs
  // because RLS policy only allows authenticated role, but API routes verify
  // tenant admin before calling here. Other tables use regular client since
  // caller has already been authenticated and authorized.
  const admin = createServiceClient();
  const supabase = await createClient();
  const { data: existing, error: existingError } = await admin
    .from('tenant_storefront_configs')
    .select('draft_config')
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (existingError) throw new Error(`Failed to load storefront draft: ${existingError.message}`);
  if (existing) {
    const config = parseStorefrontThemeConfig(existing.draft_config, tenantId);
    if (!requestedTheme || config.theme_id === requestedTheme) return config;
    const updatedConfig = switchStorefrontTheme(config, requestedTheme);
    const { error } = await admin
      .from('tenant_storefront_configs')
      .update({ draft_config: updatedConfig })
      .eq('tenant_id', tenantId);
    if (error) throw new Error(`Failed to change draft theme: ${error.message}`);
    return updatedConfig;
  }

  const [{ data: tenant, error: tenantError }, { data: legacySections, error: sectionsError }] = await Promise.all([
    supabase.from('tenants').select('settings').eq('id', tenantId).single(),
    supabase.from('tenant_storefront_sections').select('*').eq('tenant_id', tenantId).order('display_order', { ascending: true }),
  ]);
  if (tenantError || !tenant) throw new Error(`Failed to load tenant settings: ${tenantError?.message ?? 'Tenant not found'}`);
  if (sectionsError) throw new Error(`Failed to load existing storefront content: ${sectionsError.message}`);

  const selectedTheme = requestedTheme ?? STOREFRONT_DEFAULT_THEME;
  const draft = createDefaultThemeConfig(
    selectedTheme,
    (tenant.settings ?? {}) as Record<string, unknown>,
    (legacySections ?? []) as TenantStorefrontSection[],
  );
  const { error: insertError } = await admin
    .from('tenant_storefront_configs')
    .insert({
      tenant_id: tenantId,
      draft_config: draft,
      draft_base_settings: tenant.settings ?? {},
    });

  if (insertError?.code === '23505') {
    const { data: raced, error } = await admin
      .from('tenant_storefront_configs')
      .select('draft_config')
      .eq('tenant_id', tenantId)
      .single();
    if (error || !raced) throw new Error(`Failed to load concurrent storefront draft: ${error?.message ?? 'Draft not found'}`);
    return parseStorefrontThemeConfig(raced.draft_config, tenantId);
  }
  if (insertError) throw new Error(`Failed to create storefront draft: ${insertError.message}`);
  return draft;
}

export async function saveThemeDraft(tenantId: string, input: unknown): Promise<StorefrontThemeConfig> {
  const requestedDraft = parseStorefrontThemeConfig(input, tenantId);
  let draft = requestedDraft;
  const supabase = createServiceClient();
  const { data: existing, error: existingError } = await supabase
    .from('tenant_storefront_configs')
    .select('draft_config')
    .eq('tenant_id', tenantId)
    .single();
  if (existingError || !existing) {
    throw new Error(`Failed to load storefront draft before saving: ${existingError?.message ?? 'Draft not found'}`);
  }
  const current = parseStorefrontThemeConfig(existing.draft_config, tenantId);
  if (current.theme_id !== requestedDraft.theme_id) {
    const switched = switchStorefrontTheme(current, requestedDraft.theme_id);
    draft = parseStorefrontThemeConfig({
      ...switched,
      branding: {
        ...requestedDraft.branding,
        primary_color: requestedDraft.branding.primary_color === current.branding.primary_color
          ? switched.branding.primary_color : requestedDraft.branding.primary_color,
      },
      contact: requestedDraft.contact,
      sections: Object.fromEntries((Object.keys(switched.sections) as StorefrontSectionKey[]).map((key) => {
        const previous = current.sections[key];
        const requested = requestedDraft.sections[key];
        const mapped = switched.sections[key];
        return [key, {
          ...mapped,
          enabled: requested.enabled,
          heading: requested.heading === previous.heading ? mapped.heading : requested.heading,
          body: requested.body === previous.body ? mapped.body : requested.body,
          cta_label: requested.cta_label === previous.cta_label ? mapped.cta_label : requested.cta_label,
          cta_destination: requested.cta_destination,
          image_path: requested.image_path,
          benefits: requested.benefits,
        }];
      })),
    }, tenantId);
  }
  const { data, error } = await supabase
    .from('tenant_storefront_configs')
    .update({ draft_config: draft })
    .eq('tenant_id', tenantId)
    .select('draft_config')
    .single();
  if (error || !data) throw new Error(`Failed to save storefront draft: ${error?.message ?? 'Draft not found'}`);
  return parseStorefrontThemeConfig(data.draft_config, tenantId);
}

export async function getPublishedThemeConfig(tenantId: string): Promise<StorefrontThemeConfig | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('tenant_storefront_configs')
    .select('published_config')
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load published storefront theme: ${error.message}`);
  if (!data?.published_config) return null;
  return parseStorefrontThemeConfig(data.published_config, tenantId);
}

export const STOREFRONT_DEFAULT_THEME: StorefrontThemeId = 'sugar-studio';

export function isKnownTheme(value: unknown): value is StorefrontThemeId {
  return isStorefrontThemeId(value);
}
