import { Metadata } from 'next';
export const dynamic = "force-dynamic";
import { notFound } from 'next/navigation';
import StorefrontClientWrapper from '@/components/storefront/storefront-client-wrapper';
import { getTenantBySlug, getStoreLogoUrl, getStoreFaviconUrl } from '@/lib/storefront';
import { getPublishedThemeConfig } from '@/lib/storefront/theme-config';
import { platformCanonical } from "@/lib/storefront/urls";

interface StorefrontLayoutProps {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: StorefrontLayoutProps): Promise<Metadata> {
  const { slug } = await params;
  const tenant = await getTenantBySlug(slug);

  if (!tenant) {
    return {
      title: 'Store not found',
    };
  }

  const settings = tenant.settings as Record<string, unknown> | null;
  const description = settings?.description as string | undefined;
  const publishedTheme = await getPublishedThemeConfig(tenant.id);
  const faviconPath = settings && Object.prototype.hasOwnProperty.call(settings, 'favicon_url')
    ? settings.favicon_url as string | null
    : publishedTheme?.branding.favicon_path;
  const faviconUrl = await getStoreFaviconUrl(faviconPath);
  const logoUrl = await getStoreLogoUrl(tenant.id);

  return {
    title: tenant.name,
    description: description || `Welcome to ${tenant.name}`,
    alternates: { canonical: platformCanonical(`/s/${slug}`) },
    icons: faviconUrl ? { icon: faviconUrl } : undefined,
    openGraph: {
      title: tenant.name,
      description: description || `Welcome to ${tenant.name}`,
      type: 'website',
      url: platformCanonical(`/s/${slug}`),
      images: logoUrl ? [{ url: logoUrl, alt: tenant.name }] : undefined,
    },
    twitter: {
      card: logoUrl ? 'summary_large_image' : 'summary',
      title: tenant.name,
      description: description || `Welcome to ${tenant.name}`,
      images: logoUrl ? [logoUrl] : undefined,
    },
  };
}

export default async function StorefrontLayout({
  children,
  params,
}: StorefrontLayoutProps) {
  const { slug } = await params;
  const tenant = await getTenantBySlug(slug);

  if (!tenant) {
    notFound();
  }

  const settings = tenant.settings as Record<string, unknown> | null;
  const publishedTheme = await getPublishedThemeConfig(tenant.id);
  const logoPath = settings && Object.prototype.hasOwnProperty.call(settings, 'logo_url')
    ? settings.logo_url as string | null
    : publishedTheme?.branding.logo_path;
  const logoUrl = await getStoreLogoUrl(logoPath);
  const primaryColor = typeof settings?.primary_color === 'string'
    ? settings.primary_color
    : publishedTheme?.branding.primary_color ?? '#111111';

  return (
    <StorefrontClientWrapper
      tenantId={tenant.id}
      tenantSlug={slug}
      storeName={tenant.name}
      logoUrl={logoUrl}
      primaryColor={primaryColor}
      tenant={tenant}
      themeId={publishedTheme?.theme_id}
      themeConfig={publishedTheme ? {
        ...publishedTheme,
        contact: {
          email: typeof settings?.contact_email === 'string' ? settings.contact_email : '',
          phone: typeof settings?.contact_phone === 'string' ? settings.contact_phone : '',
          address: typeof settings?.address === 'string' ? settings.address : '',
        },
      } : undefined}
    >
      {children}
    </StorefrontClientWrapper>
  );
}
