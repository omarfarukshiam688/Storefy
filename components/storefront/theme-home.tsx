import 'server-only';
import Image from 'next/image';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { getStorefrontCategories, getStorefrontProducts, getFeaturedProducts, getPrimaryImageUrlsForProducts, getHeroImageSignedUrl } from '@/lib/storefront';
import { getAboutImageSignedUrl } from '@/lib/storage';
import { getStoreReviews } from '@/lib/reviews';
import { ProductGrid } from '@/components/storefront/product-grid';
import type { StorefrontThemeConfig } from '@/lib/storefront/themes';
import type { Tenant } from '@/types';
import { StorefrontUrls } from "@/lib/storefront/urls";

function ThemeHero({
  themeId,
  name,
  slug,
  heading,
  body,
  cta,
  destination,
  imageUrl,
}: {
  themeId: StorefrontThemeConfig['theme_id'];
  name: string;
  slug: string;
  heading: string;
  body: string;
  cta: string;
  destination: string;
  imageUrl: string | null;
}) {
  const image = imageUrl ? (
    <div className="relative aspect-[4/3] overflow-hidden rounded-[2rem] bg-white/10">
      <Image src={imageUrl} alt={heading} fill priority sizes="(max-width: 768px) 100vw, 48vw" className="object-cover" />
    </div>
  ) : (
    <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-[2rem] bg-gradient-to-br from-white/70 to-black/5">
      <span className="text-[clamp(5rem,15vw,12rem)] font-black leading-none opacity-20">{name.slice(0, 1)}</span>
      <span className="absolute bottom-5 right-5 rounded-full bg-white/80 px-4 py-2 text-sm font-semibold">{name}</span>
    </div>
  );
  const shop = () => (
    <Link href={destination === './products' || destination === '/products' || !destination ? StorefrontUrls.products(`/s/${slug}`) : destination} className="inline-flex min-h-11 items-center rounded-full px-5 py-3 text-sm font-semibold text-white" style={{ backgroundColor: 'var(--brand-primary)' }}>
      {cta || 'Explore products'}
    </Link>
  );

  if (themeId === 'sugar-studio') {
    return <section className="bg-[#fff5ec] px-4 py-8 sm:px-8 sm:py-14"><div className="mx-auto grid max-w-6xl items-center gap-8 rounded-[2rem] bg-[#fae4d7] p-6 sm:p-10 lg:grid-cols-[1.05fr_.95fr]"><div className="py-4 sm:py-8"><p className="mb-4 text-xs font-bold uppercase tracking-[.25em] text-[#a94f39]">Freshly made, just for you</p><h1 className="max-w-xl text-4xl font-black leading-[1.02] tracking-tight text-[#41251f] sm:text-6xl">{heading}</h1><p className="mt-5 max-w-lg text-base leading-7 text-[#684a40]">{body}</p><div className="mt-7">{shop()}</div></div><div className="rounded-[2rem] bg-[#efc5ae] p-3">{image}</div></div></section>;
  }
  if (themeId === 'hearth-table') {
    return <section className="bg-[#263a2a] px-4 py-12 text-[#fbf6e8] sm:px-8 sm:py-16"><div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-2"><div><p className="mb-5 text-xs font-bold uppercase tracking-[.28em] text-[#d9ae76]">A seat is always waiting</p><h1 className="max-w-xl text-4xl font-black leading-[1.05] sm:text-6xl">{heading}</h1><p className="mt-5 max-w-lg text-base leading-7 text-[#d6dfd0]">{body}</p><div className="mt-7">{shop()}</div></div><div className="rounded-[45%_45%_1.5rem_1.5rem] bg-[#d7d0ac] p-3">{image}</div></div></section>;
  }
  if (themeId === 'mode-atelier') {
    return <section className="bg-[#eeece8] px-4 py-10 sm:px-8 sm:py-14"><div className="mx-auto grid max-w-7xl items-center gap-6 lg:grid-cols-[1fr_.85fr]"><div className="order-2 py-4 lg:order-1"><p className="mb-4 text-xs font-semibold uppercase tracking-[.32em] text-black/60">Collection / 01</p><h1 className="max-w-3xl text-5xl font-black uppercase leading-[.88] tracking-[-.07em] text-black sm:text-7xl xl:text-8xl">{heading}</h1><p className="mt-6 max-w-md text-base leading-7 text-black/65">{body}</p><div className="mt-7">{shop()}</div></div><div className="order-1 bg-[#d8d5d0] p-3 lg:order-2">{image}</div></div></section>;
  }
  if (themeId === 'glow-house') {
    return <section className="bg-[#fbf0f3] px-4 py-12 text-center sm:px-8 sm:py-16"><div className="mx-auto max-w-6xl"><p className="mb-4 text-xs font-semibold uppercase tracking-[.3em] text-[#a65e73]">A ritual of your own</p><h1 className="mx-auto max-w-3xl text-4xl font-medium leading-tight tracking-[-.04em] text-[#4d3039] sm:text-6xl">{heading}</h1><p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-[#765b63]">{body}</p><div className="mt-7">{shop()}</div><div className="mx-auto mt-10 max-w-3xl rounded-[48%] bg-[#f0d7df] p-3">{image}</div></div></section>;
  }
  if (themeId === 'circuit-lab') {
    return <section className="bg-[#0d1423] px-4 py-10 text-white sm:px-8 sm:py-14"><div className="mx-auto grid max-w-6xl items-center gap-8 rounded-3xl border border-blue-300/15 bg-[linear-gradient(125deg,#16253d,#101725_60%,#152039)] p-6 sm:p-10 lg:grid-cols-[1fr_1fr]"><div><p className="mb-5 font-mono text-xs font-bold uppercase tracking-[.25em] text-blue-300">STORE / SYSTEM READY</p><h1 className="max-w-xl text-4xl font-bold leading-[1.04] tracking-tight sm:text-6xl">{heading}</h1><p className="mt-5 max-w-lg text-base leading-7 text-slate-300">{body}</p><div className="mt-7">{shop()}</div></div><div className="rounded-xl border border-blue-200/20 bg-slate-950/60 p-3">{image}</div></div></section>;
  }
  if (themeId === 'form-and-field') {
    return <section className="bg-[#f2f0e8] px-4 py-12 sm:px-8 sm:py-16"><div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-2"><div className="order-2 lg:order-1"><p className="mb-4 text-xs font-semibold uppercase tracking-[.25em] text-[#6d654f]">Objects for everyday living</p><h1 className="max-w-xl text-4xl font-medium leading-[1.08] tracking-[-.04em] text-[#34342c] sm:text-6xl">{heading}</h1><p className="mt-5 max-w-lg text-base leading-7 text-[#68665a]">{body}</p><div className="mt-7">{shop()}</div></div><div className="order-1 bg-[#ddd8c9] p-3 lg:order-2">{image}</div></div></section>;
  }
  if (themeId === 'paper-trail') {
    return <section className="bg-[#f7f0dd] px-4 py-10 sm:px-8 sm:py-14"><div className="mx-auto grid max-w-6xl items-center gap-8 border-y border-[#cbbd9a] py-8 sm:py-12 lg:grid-cols-[.8fr_1.2fr]"><div className="order-2 lg:order-1"><p className="mb-4 font-serif text-sm italic text-[#8b452f]">Independent books & paper goods</p><h1 className="max-w-xl font-serif text-5xl leading-[.98] tracking-[-.04em] text-[#38291e] sm:text-7xl">{heading}</h1><p className="mt-5 max-w-lg text-base leading-7 text-[#685747]">{body}</p><div className="mt-7">{shop()}</div></div><div className="order-1 rotate-1 bg-[#e8dcbf] p-3 shadow-xl lg:order-2">{image}</div></div></section>;
  }
  return <section className="bg-[#c83f25] px-4 py-10 text-white sm:px-8 sm:py-14"><div className="mx-auto grid max-w-6xl items-center gap-8 lg:grid-cols-[1.1fr_.9fr]"><div className="order-2 lg:order-1"><p className="mb-4 text-xs font-black uppercase tracking-[.3em]">Train for your next</p><h1 className="max-w-2xl text-5xl font-black uppercase leading-[.88] tracking-[-.06em] sm:text-7xl">{heading}</h1><p className="mt-5 max-w-lg text-base font-medium leading-7 text-white/85">{body}</p><div className="mt-7">{shop()}</div></div><div className="order-1 -rotate-2 bg-[#f0e9df] p-3 lg:order-2">{image}</div></div></section>;
}

export async function ThemeHome({
  tenant,
  config,
  preview = false,
}: {
  tenant: Tenant;
  config: StorefrontThemeConfig;
  preview?: boolean;
}) {
  const [categories, featuredProducts, allProducts, reviews] = await Promise.all([
    getStorefrontCategories(tenant.id),
    getFeaturedProducts(tenant.id, 8),
    getStorefrontProducts(tenant.id, { page: 1, page_size: 8, sort_by: 'created_at', sort_order: 'desc' }),
    getStoreReviews(tenant.id, 4).catch(() => []),
  ]);
  const products = featuredProducts.length ? featuredProducts : allProducts.products;
  const imageUrls = await getPrimaryImageUrlsForProducts(tenant.id, products.map((product) => product.id));
  const heroImagePath = config.sections.hero.image_path;
  const aboutImagePath = config.sections.about_us.image_path;
  const [heroImage, aboutImage] = await Promise.all([
    heroImagePath ? getHeroImageSignedUrl(heroImagePath, 3600) : Promise.resolve(null),
    aboutImagePath ? getAboutImageSignedUrl(aboutImagePath, 3600) : Promise.resolve(null),
  ]);
  const sortedSections = Object.entries(config.sections).sort(([, a], [, b]) => a.order - b.order);

  return (
    <div data-store-theme={config.theme_id} style={{ '--brand-primary': config.branding.primary_color } as CSSProperties}>
      {preview && <div className="bg-slate-950 px-4 py-2 text-center text-xs font-semibold text-white">READ-ONLY STOREFRONT PREVIEW · Catalog data is live</div>}
      {sortedSections.map(([key, section]) => {
        if (!section.enabled) return null;
        if (key === 'hero') {
          return <ThemeHero key={key} themeId={config.theme_id} name={tenant.name} slug={tenant.slug} heading={section.heading} body={section.body} cta={section.cta_label} destination={section.cta_destination} imageUrl={heroImage} />;
        }
        if (key === 'categories' && categories.length) {
          return (
            <section key={key} id="categories" className="mx-auto max-w-6xl px-4 py-12 sm:px-8">
              <p className="mb-2 text-xs font-semibold uppercase tracking-[.2em] text-[var(--brand-primary)]">Explore</p>
              <h2 className="text-3xl font-bold tracking-tight text-slate-950">{section.heading}</h2>
              {section.body && <p className="mt-2 max-w-2xl text-slate-600">{section.body}</p>}
              <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {categories.map((category) => (
                  <Link
                    key={category.id}
                    href={StorefrontUrls.categories(`/s/${tenant.slug}`, category.slug)}
                    className={`min-h-28 p-5 text-lg font-semibold text-slate-900 transition hover:-translate-y-0.5 ${
                      config.theme_id === 'sugar-studio' ? 'rounded-[2rem] bg-[#fae4d7]'
                        : config.theme_id === 'hearth-table' ? 'rounded-t-[3rem] bg-[#e6eadf]'
                          : config.theme_id === 'mode-atelier' ? 'rounded-none border-b-2 border-black uppercase tracking-wide'
                            : config.theme_id === 'glow-house' ? 'rounded-[35%] bg-[#fbf0f3] text-center'
                              : config.theme_id === 'circuit-lab' ? 'rounded-xl border border-blue-200 bg-[#eaf2ff]'
                                : config.theme_id === 'form-and-field' ? 'rounded-sm bg-[#f2f0e8]'
                                  : config.theme_id === 'paper-trail' ? 'rounded-none border-y border-[#cbbd9a] bg-[#f7f0dd] font-serif'
                                    : 'rounded-none border-l-4 border-[#c83f25] bg-[#f4f1ed] uppercase'
                    }`}
                  >
                    {category.name}<span className="mt-2 block text-sm font-normal text-slate-600">Shop collection →</span>
                  </Link>
                ))}
              </div>
            </section>
          );
        }
        if (key === 'featured_products') {
          return (
            <section key={key} id="featured_products" className="bg-white px-4 py-12 sm:px-8">
              <div className="mx-auto max-w-6xl">
                <div className="mb-6 flex items-end justify-between gap-4">
                  <div><p className="mb-2 text-xs font-semibold uppercase tracking-[.2em] text-[var(--brand-primary)]">Store catalog</p><h2 className="text-3xl font-bold tracking-tight text-slate-950">{section.heading}</h2>{section.body && <p className="mt-2 text-slate-600">{section.body}</p>}</div>
                  {products.length > 0 && <Link href={StorefrontUrls.products(`/s/${tenant.slug}`)} className="text-sm font-semibold text-[var(--brand-primary)]">View all</Link>}
                </div>
                {products.length > 0
                  ? <ProductGrid products={products} imageUrls={imageUrls} tenantSlug={tenant.slug} readOnly={preview} themeId={config.theme_id} />
                  : <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600">No active products yet. Add products in your dashboard to show your real catalog here.</div>}
              </div>
            </section>
          );
        }
        if (key === 'about_us' && (section.body || aboutImage)) {
          return (
            <section key={key} className={`px-4 py-14 sm:px-8 ${config.theme_id === 'paper-trail' ? 'bg-[#f7f0dd]' : config.theme_id === 'glow-house' ? 'bg-[#fbf0f3]' : config.theme_id === 'circuit-lab' ? 'bg-[#eaf2ff]' : config.theme_id === 'form-and-field' ? 'bg-[#f2f0e8]' : 'bg-slate-50'}`}>
              <div className="mx-auto grid max-w-6xl items-center gap-8 lg:grid-cols-2">
                <div><p className="mb-2 text-xs font-semibold uppercase tracking-[.2em] text-[var(--brand-primary)]">Our story</p><h2 className="text-3xl font-bold tracking-tight text-slate-950">{section.heading}</h2><p className="mt-4 whitespace-pre-line leading-7 text-slate-600">{section.body}</p></div>
                {aboutImage && <div className="relative aspect-[4/3] overflow-hidden rounded-3xl"><Image src={aboutImage} alt={section.heading} fill sizes="(max-width: 768px) 100vw, 50vw" className="object-cover" /></div>}
              </div>
            </section>
          );
        }
        if (key === 'why_choose_us' && (section.body || section.benefits.length > 0)) {
          return <section key={key} className="px-4 py-12 sm:px-8"><div className={`mx-auto max-w-6xl p-8 sm:p-10 ${config.theme_id === 'mode-atelier' ? 'rounded-none border-y-2 border-black' : config.theme_id === 'hearth-table' ? 'rounded-3xl bg-[#e6eadf]' : config.theme_id === 'glow-house' ? 'rounded-[2rem] bg-[#fbf0f3]' : config.theme_id === 'circuit-lab' ? 'rounded-xl bg-[#0d1423] text-white' : config.theme_id === 'paper-trail' ? 'rounded-none border-y border-[#cbbd9a] bg-[#f7f0dd] font-serif' : config.theme_id === 'motion-club' ? 'rounded-none border-l-8 border-[#c83f25] bg-[#f4f1ed] uppercase' : 'rounded-3xl bg-[var(--brand-primary)]/10'}`}><h2 className="text-2xl font-bold">{section.heading}</h2><p className="mt-3 max-w-3xl leading-7 opacity-80">{section.body}</p>{section.benefits.length > 0 && <div className="mt-6 grid gap-3 sm:grid-cols-3">{section.benefits.map((benefit, index) => <div key={`${benefit.title}-${index}`} className="rounded-xl border border-current/10 bg-white/70 p-4 text-slate-800"><h3 className="font-semibold">{benefit.title}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{benefit.description}</p></div>)}</div>}</div></section>;
        }
        if (key === 'reviews' && reviews.length) {
          return <section key={key} className="bg-white px-4 py-12 sm:px-8"><div className="mx-auto max-w-6xl"><h2 className="text-3xl font-bold text-slate-950">{section.heading}</h2><div className="mt-5 grid gap-4 sm:grid-cols-2">{reviews.map((review) => <blockquote key={review.id} className="rounded-2xl border border-slate-200 p-5 text-sm text-slate-700"><p>“{review.review_text}”</p><footer className="mt-3 font-semibold">{review.customer_name || 'Customer'}</footer></blockquote>)}</div></div></section>;
        }
        if (key === 'contact' && (config.contact.email || config.contact.phone || config.contact.address)) {
          return <section key={key} className="bg-slate-950 px-4 py-12 text-white sm:px-8"><div className="mx-auto max-w-6xl"><h2 className="text-3xl font-bold">{section.heading}</h2><p className="mt-2 max-w-2xl text-slate-300">{section.body}</p><div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-200">{config.contact.email && <a href={`mailto:${config.contact.email}`}>{config.contact.email}</a>}{config.contact.phone && <a href={`tel:${config.contact.phone}`}>{config.contact.phone}</a>}{config.contact.address && <span>{config.contact.address}</span>}</div></div></section>;
        }
        if (key === 'footer' && section.body) {
          return <section key={key} className="bg-slate-100 px-4 py-8 text-center text-sm text-slate-600 sm:px-8">{section.body}</section>;
        }
        return null;
      })}
    </div>
  );
}
