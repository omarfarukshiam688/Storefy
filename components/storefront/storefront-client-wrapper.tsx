'use client';

import * as React from 'react';
import { CartProvider } from '@/lib/cart/cart-context';
import { StoreHeader } from './store-header';
import { StoreFooter } from './store-footer';
import { PageTransition } from './page-transition';
import { CartDrawer } from './cart-drawer';
import type { Tenant } from '@/types';
import type { StorefrontThemeConfig } from '@/lib/storefront/themes';

export function StorefrontClientWrapper({
  children,
  tenantId,
  tenantSlug,
  storeName,
  logoUrl,
  primaryColor,
  tenant,
  themeId,
  themeConfig,
  readOnly = false,
}: {
  children: React.ReactNode;
  tenantId: string;
  tenantSlug: string;
  storeName: string;
  logoUrl: string | null;
  primaryColor: string;
  tenant: Tenant;
  themeId?: StorefrontThemeConfig['theme_id'];
  themeConfig?: StorefrontThemeConfig;
  readOnly?: boolean;
}) {
  return (
    <CartProvider tenantId={tenantId} tenantSlug={tenantSlug}>
      <div
        className="flex min-h-screen flex-col bg-white text-slate-900"
        style={{ '--brand-primary': primaryColor } as React.CSSProperties}
        data-store-theme={themeId}
      >
        <StoreHeader storeName={storeName} logoUrl={logoUrl} primaryColor={primaryColor} tenantSlug={tenantSlug} tenant={tenant} themeId={themeId} readOnly={readOnly} />
        <main className="flex flex-1 flex-col">
          <PageTransition>{children}</PageTransition>
        </main>
        <StoreFooter
          tenant={tenant}
          logoUrl={logoUrl}
          themeId={themeId}
          contact={themeConfig?.contact}
          footerDescription={themeConfig?.sections.footer.body}
        />
        {!readOnly && <CartDrawer />}
      </div>
    </CartProvider>
  );
}

export default StorefrontClientWrapper;
