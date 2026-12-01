'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ImageUploadWithCrop } from '@/components/ui/image-upload-with-crop';
import { STOREFRONT_THEMES, type StorefrontThemeConfig, type StorefrontThemeId } from '@/lib/storefront/themes';
import type { StorefrontSectionKey } from '@/types';

const SECTIONS: { key: StorefrontSectionKey; label: string; image?: boolean }[] = [
  { key: 'hero', label: 'Hero', image: true },
  { key: 'categories', label: 'Categories' },
  { key: 'featured_products', label: 'Product catalog' },
  { key: 'why_choose_us', label: 'Why choose us' },
  { key: 'about_us', label: 'About', image: true },
  { key: 'reviews', label: 'Reviews' },
  { key: 'contact', label: 'Contact' },
  { key: 'footer', label: 'Footer' },
];

export function StorefrontThemeEditor({
  tenantId,
  tenantSlug,
  initialTheme,
}: {
  tenantId: string;
  tenantSlug: string;
  initialTheme?: StorefrontThemeId;
}) {
  const router = useRouter();
  const [config, setConfig] = React.useState<StorefrontThemeConfig | null>(null);
  const [activeSection, setActiveSection] = React.useState<StorefrontSectionKey>('hero');
  const [imageUrls, setImageUrls] = React.useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    const themeUrl = initialTheme ? `/api/tenants/${tenantId}/storefront/theme?theme_id=${initialTheme}` : `/api/tenants/${tenantId}/storefront/theme`;
    fetch(themeUrl)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Failed to load storefront draft');
        if (active) setConfig(result.config);
      })
      .catch((error: unknown) => {
        if (active) toast.error(error instanceof Error ? error.message : 'Failed to load storefront draft');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, [tenantId]);

  React.useEffect(() => {
    if (!config) return;
    const paths = [
      config.sections.hero.image_path,
      config.sections.about_us.image_path,
      config.branding.logo_path,
      config.branding.favicon_path,
    ].filter((path): path is string => !!path && path.startsWith(`tenant/${tenantId}/branding/`));
    let active = true;
    Promise.all(paths.map(async (path) => {
      const response = await fetch(`/api/tenants/${tenantId}/storefront/theme-assets?path=${encodeURIComponent(path)}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to load storefront image');
      return [path, result.signed_url] as const;
    })).then((entries) => {
      if (active) setImageUrls(Object.fromEntries(entries));
    }).catch((error: unknown) => {
      if (active) console.error('Theme image preview resolution failed:', error);
    });
    return () => { active = false; };
  }, [config, tenantId]);

  const updateConfig = (update: (current: StorefrontThemeConfig) => StorefrontThemeConfig) => {
    setConfig((current) => current ? update(current) : current);
  };

  const updateSection = (key: StorefrontSectionKey, patch: Partial<StorefrontThemeConfig['sections'][StorefrontSectionKey]>) => {
    updateConfig((current) => ({
      ...current,
      sections: { ...current.sections, [key]: { ...current.sections[key], ...patch } },
    }));
  };

  const saveDraft = async () => {
    if (!config) throw new Error('Storefront draft is not loaded');
    const response = await fetch(`/api/tenants/${tenantId}/storefront/theme`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ config }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Failed to save draft');
    setConfig(result.config);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await saveDraft();
      toast.success('Draft saved');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save draft');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePreview = async () => {
    setIsSaving(true);
    try {
      await saveDraft();
      router.push('/dashboard/storefront/preview');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save draft');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) return <p className="py-12 text-center text-sm text-muted-foreground">Loading your draft…</p>;
  if (!config) return <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">The storefront draft could not be loaded. Confirm the storefront-theme migration has been applied, then try again.</div>;

  const selectedSection = config.sections[activeSection];
  const theme = STOREFRONT_THEMES.find((item) => item.id === config.theme_id)!;
  const currentImage = selectedSection.image_path ? imageUrls[selectedSection.image_path] : null;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.18em] text-violet-700">Storefront / Theme editor</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">{theme.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Changes stay in your draft until you publish.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => router.push('/dashboard/storefront/themes')}>Choose another theme</Button>
          <Button variant="outline" onClick={handleSave} disabled={isSaving}>{isSaving ? 'Saving…' : 'Save draft'}</Button>
          <Button onClick={handlePreview} disabled={isSaving}>See preview</Button>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav aria-label="Storefront sections" className="space-y-2 rounded-xl border bg-white p-3">
          <h2 className="px-2 py-1 text-sm font-semibold">Edit sections</h2>
          {SECTIONS.map((section) => (
            <button
              type="button"
              key={section.key}
              onClick={() => setActiveSection(section.key)}
              aria-current={activeSection === section.key ? 'page' : undefined}
              className={`flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left text-sm ${
                activeSection === section.key ? 'bg-violet-50 font-semibold text-violet-800' : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              {section.label}
              <span className="text-xs text-slate-500">{config.sections[section.key].enabled ? 'On' : 'Off'}</span>
            </button>
          ))}
          <div className="border-t px-2 pt-4">
            <Label htmlFor="theme-primary-color">Primary color</Label>
            <div className="mt-2 flex items-center gap-2">
              <Input
                id="theme-primary-color"
                type="color"
                value={config.branding.primary_color}
                onChange={(event) => updateConfig((current) => ({ ...current, branding: { ...current.branding, primary_color: event.target.value } }))}
                className="h-10 w-14 p-1"
              />
              <span className="font-mono text-xs text-muted-foreground">{config.branding.primary_color}</span>
            </div>
            {(['logo', 'favicon'] as const).map((asset) => {
              const path = asset === 'logo' ? config.branding.logo_path : config.branding.favicon_path;
              const url = path ? imageUrls[path] ?? (path.startsWith('http') ? path : null) : null;
              const aspectRatio = asset === 'logo' ? 1 : 1;
              return (
                <div key={asset} className="mt-4 space-y-2 border-t pt-3">
                  <ImageUploadWithCrop
                    onUpload={async (file, crop) => {
                      const formData = new FormData();
                      formData.set('file', file);
                      formData.set('section', asset);
                      formData.set('crop', JSON.stringify(crop));
                      const response = await fetch(`/api/tenants/${tenantId}/storefront/theme-assets`, { method: 'POST', body: formData });
                      const result = await response.json();
                      if (!response.ok) throw new Error(result.error || 'Image upload failed');
                      updateConfig((current) => ({
                        ...current,
                        branding: { ...current.branding, [asset === 'logo' ? 'logo_path' : 'favicon_path']: result.image_path },
                      }));
                      setImageUrls((prev) => ({ ...prev, [result.image_path]: result.signed_url }));
                      return { url: result.signed_url, path: result.image_path, crop: result.crop };
                    }}
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    maxSizeMB={5}
                    aspectRatio={aspectRatio}
                    initialImage={url || undefined}
                    onRemove={() => {
                      updateConfig((current) => ({ ...current, branding: { ...current.branding, [asset === 'logo' ? 'logo_path' : 'favicon_path']: null } }));
                    }}
                    uploadLabel={asset === 'logo' ? 'Upload logo' : 'Upload favicon'}
                    cropLabel={asset === 'logo' ? 'Crop logo' : 'Crop favicon'}
                  />
                </div>
              );
            })}
          </div>
        </nav>

        <section className="space-y-5 rounded-xl border bg-white p-5 sm:p-7" aria-labelledby="section-editor-title">
          <div className="flex items-center justify-between gap-4">
            <h2 id="section-editor-title" className="text-xl font-semibold">{SECTIONS.find((item) => item.key === activeSection)?.label}</h2>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={selectedSection.enabled}
                onChange={(event) => updateSection(activeSection, { enabled: event.target.checked })}
                className="h-4 w-4 accent-violet-700"
              />
              Show section
            </label>
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="theme-section-heading">Heading</Label>
              <Input id="theme-section-heading" value={selectedSection.heading} onChange={(event) => updateSection(activeSection, { heading: event.target.value })} maxLength={160} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="theme-section-body">Description</Label>
              <textarea
                id="theme-section-body"
                value={selectedSection.body}
                onChange={(event) => updateSection(activeSection, { body: event.target.value })}
                maxLength={3000}
                rows={5}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            {activeSection === 'hero' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="theme-cta-label">Button label</Label>
                  <Input id="theme-cta-label" value={selectedSection.cta_label} onChange={(event) => updateSection(activeSection, { cta_label: event.target.value })} maxLength={60} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="theme-cta-destination">Button destination</Label>
                  <Input id="theme-cta-destination" value={selectedSection.cta_destination} onChange={(event) => updateSection(activeSection, { cta_destination: event.target.value })} placeholder="./products" />
                  <p className="text-xs text-muted-foreground">Use ./products, /products or a section anchor such as #categories.</p>
                </div>
              </div>
            )}
            {activeSection === 'why_choose_us' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Benefits</h3>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => updateSection(activeSection, { benefits: [...selectedSection.benefits, { title: '', description: '' }] })}
                    disabled={selectedSection.benefits.length >= 6}
                  >
                    Add benefit
                  </Button>
                </div>
                {selectedSection.benefits.map((benefit, index) => (
                  <div key={`${index}`} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_2fr_auto]">
                    <Input
                      aria-label={`Benefit ${index + 1} title`}
                      value={benefit.title}
                      maxLength={120}
                      onChange={(event) => {
                        const benefits = [...selectedSection.benefits];
                        benefits[index] = { ...benefits[index], title: event.target.value };
                        updateSection(activeSection, { benefits });
                      }}
                      placeholder="Benefit title"
                    />
                    <Input
                      aria-label={`Benefit ${index + 1} description`}
                      value={benefit.description}
                      maxLength={500}
                      onChange={(event) => {
                        const benefits = [...selectedSection.benefits];
                        benefits[index] = { ...benefits[index], description: event.target.value };
                        updateSection(activeSection, { benefits });
                      }}
                      placeholder="Short benefit description"
                    />
                    <Button type="button" variant="ghost" size="sm" onClick={() => updateSection(activeSection, { benefits: selectedSection.benefits.filter((_, itemIndex) => itemIndex !== index) })}>Remove</Button>
                  </div>
                ))}
              </div>
            )}
            {SECTIONS.find((item) => item.key === activeSection)?.image && (
              <div className="space-y-3">
                <Label>Section image</Label>
                <ImageUploadWithCrop
                  onUpload={async (file, crop) => {
                    const formData = new FormData();
                    formData.set('file', file);
                    formData.set('section', activeSection);
                    formData.set('crop', JSON.stringify(crop));
                    const response = await fetch(`/api/tenants/${tenantId}/storefront/theme-assets`, { method: 'POST', body: formData });
                    const result = await response.json();
                    if (!response.ok) throw new Error(result.error || 'Image upload failed');
                    updateSection(activeSection, { image_path: result.image_path });
                    setImageUrls((prev) => ({ ...prev, [result.image_path]: result.signed_url }));
                    return { url: result.signed_url, path: result.image_path, crop: result.crop };
                  }}
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  maxSizeMB={5}
                  aspectRatio={activeSection === 'hero' ? 16 / 9 : 4 / 3}
                  initialImage={currentImage || undefined}
                  onRemove={() => updateSection(activeSection, { image_path: null })}
                  uploadLabel="Upload section image"
                  cropLabel="Crop section image"
                />
              </div>
            )}
            {activeSection === 'contact' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2"><Label htmlFor="theme-contact-email">Contact email</Label><Input id="theme-contact-email" type="email" value={config.contact.email} onChange={(event) => updateConfig((current) => ({ ...current, contact: { ...current.contact, email: event.target.value } }))} maxLength={254} /></div>
                <div className="space-y-2"><Label htmlFor="theme-contact-phone">Contact phone</Label><Input id="theme-contact-phone" type="tel" value={config.contact.phone} onChange={(event) => updateConfig((current) => ({ ...current, contact: { ...current.contact, phone: event.target.value } }))} maxLength={40} /></div>
                <div className="space-y-2 sm:col-span-2"><Label htmlFor="theme-contact-address">Address</Label><Input id="theme-contact-address" value={config.contact.address} onChange={(event) => updateConfig((current) => ({ ...current, contact: { ...current.contact, address: event.target.value } }))} maxLength={500} /></div>
              </div>
            )}
          </div>
        </section>
      </div>
      <p className="text-xs text-muted-foreground">Storefront products and prices always come from your existing product catalog.</p>
      <span className="sr-only">Store URL: {tenantSlug}</span>
    </div>
  );
}
