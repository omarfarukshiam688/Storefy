'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X, Store, ShoppingCart } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useCart } from '@/lib/cart/cart-context';
import type { Tenant } from '@/types';
import type { StorefrontThemeConfig } from '@/lib/storefront/themes';
import { SearchBar } from './search-bar';
import { StorefrontUrls } from "@/lib/storefront/urls";

interface StoreHeaderProps {
  storeName: string;
  logoUrl?: string | null;
  primaryColor?: string;
  tenantSlug?: string;
  tenant?: Tenant;
  themeId?: StorefrontThemeConfig['theme_id'];
  readOnly?: boolean;
}

export function StoreHeader({ storeName, logoUrl, primaryColor = '#111111', tenantSlug = '', themeId, readOnly = false }: StoreHeaderProps) {
  const [isMenuOpen, setIsMenuOpen] = React.useState(false);
  const pathname = usePathname();
  const { cartCount, openCart } = useCart();
  React.useEffect(() => {
    if (!isMenuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMenuOpen(false);
    };
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isMenuOpen]);

  const basePath = `/s/${tenantSlug}`;
  const homePath = StorefrontUrls.home(basePath);
  const productsPath = StorefrontUrls.products(basePath);
  const cartPath = StorefrontUrls.cart(basePath);
  const darkHeader = themeId === 'circuit-lab' || themeId === 'mode-atelier';

  const navLinks = [
    { href: homePath, label: 'Home' },
    { href: productsPath, label: 'Products' },
    { href: cartPath, label: 'Cart' },
  ];

  const isActive = (href: string) => {
    if (href === homePath) {
      return pathname === homePath || pathname.endsWith('/products') || pathname.endsWith('/categories');
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const headerStyle = {
    '--brand-primary': primaryColor,
  } as React.CSSProperties;

  return (
    <header data-store-theme={themeId} className={`sticky top-0 z-40 border-b border-slate-200/70 backdrop-blur-xl ${themeId === 'circuit-lab' ? 'bg-[#0d1423] text-white' : themeId === 'mode-atelier' ? 'bg-[#171717] text-white' : 'bg-white/95'}`} style={headerStyle}>
      <div className="mx-auto hidden max-w-6xl items-center justify-between px-4 py-3 sm:px-6 md:flex lg:px-8">
        <Link
          href={homePath}
          className="flex items-center gap-2.5"
        >
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={storeName}
              className="h-11 w-auto object-contain sm:h-12"
            />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-sky-500 text-white shadow-sm sm:h-11 sm:w-11">
              <Store className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
          )}
          <span className={`text-lg font-semibold tracking-[-0.03em] sm:text-xl ${darkHeader ? 'text-white' : 'text-slate-900'}`}>
            {storeName}
          </span>
        </Link>

        <nav className="hidden items-center gap-6 md:flex">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                'text-sm font-medium transition-all',
                isActive(link.href)
                  ? 'text-[var(--brand-primary,theme(colors.violet.700))]'
                  : darkHeader ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-900'
              )}
            >
              {link.label}
            </Link>
          ))}
          {!readOnly && <Button
            variant="ghost"
            size="icon"
            onClick={openCart}
            aria-label="Open cart"
            className={`relative ${darkHeader ? 'text-white hover:bg-white/10 hover:text-white' : ''}`}
          >
            <ShoppingCart className="h-5 w-5" />
            {cartCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </Button>}
        </nav>

      </div>

      <div className="flex h-[64px] items-center gap-2 px-3 md:hidden">
          {!readOnly && <Button
            variant="ghost"
            size="icon"
            onClick={() => setIsMenuOpen(true)}
            aria-label="Open menu"
            className="h-11 w-10 shrink-0"
          >
            <Menu className={`h-7 w-7 ${darkHeader ? 'text-white' : 'text-slate-800'}`} />
          </Button>}
          <SearchBar
            tenantSlug={tenantSlug}
            placeholder="Search Products, Brands & More..."
            className="min-w-0 flex-1"
          />
          <div className="flex w-10 justify-end">
          <Button
            variant="ghost"
            size="icon"
            onClick={openCart}
            aria-label="Open cart"
            className={`relative h-11 w-11 ${darkHeader ? 'text-white hover:bg-white/10 hover:text-white' : ''}`}
          >
            <ShoppingCart className={`h-7 w-7 ${darkHeader ? 'text-white' : 'text-slate-800'}`} />
            {cartCount > 0 && (
              <span className="absolute right-0 top-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[11px] font-bold text-white ring-2 ring-white">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </Button>
          </div>
      </div>

      {isMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 md:hidden"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsMenuOpen(false);
          }}
        >
          <div className="absolute inset-y-0 left-0 h-dvh w-[82%] max-w-sm overflow-y-auto bg-white shadow-2xl animate-in slide-in-from-left" style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top))', paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
            <div className="px-5">
            <div className="flex items-center justify-between pb-4">
              <span className="text-lg font-semibold tracking-[-0.03em] text-slate-900">
                Menu
              </span>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsMenuOpen(false)}
                aria-label="Close menu"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <nav className="mt-8 space-y-2">
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setIsMenuOpen(false)}
                  className={cn(
                    'flex min-h-12 items-center justify-between rounded-xl border border-transparent px-3 py-3 text-base font-medium transition-colors',
                    isActive(link.href)
                      ? 'border-violet-200 bg-violet-50 text-violet-700'
                      : 'text-slate-700 hover:border-violet-200 hover:bg-violet-50'
                  )}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
