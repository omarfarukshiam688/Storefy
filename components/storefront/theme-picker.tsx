'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ThemeCard } from '@/components/storefront/theme-card';
import { STOREFRONT_THEMES, type StorefrontThemeConfig, type StorefrontThemeId } from '@/lib/storefront/themes';

export function StorefrontThemePicker({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  const [config, setConfig] = React.useState<StorefrontThemeConfig | null>(null);
  const [selectedTheme, setSelectedTheme] = React.useState<StorefrontThemeId | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    fetch(`/api/tenants/${tenantId}/storefront/theme`)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Failed to load theme choices');
        if (!active) return;
        setConfig(result.config);
        setSelectedTheme(result.config.theme_id);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Failed to load theme choices');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, [tenantId]);

  const handlePreview = (themeId: StorefrontThemeId) => {
    router.push(`/dashboard/storefront/preview?theme=${themeId}`);
  };

  const handleUseTheme = async (themeId: StorefrontThemeId) => {
    setIsSaving(true);
    try {
      const response = await fetch(`/api/tenants/${tenantId}/storefront/theme`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: { ...config, theme_id: themeId } }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to save theme');
      router.push('/dashboard/storefront/editor');
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : 'Failed to save theme');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) return <p className="py-12 text-center text-sm text-muted-foreground">Loading themes…</p>;
  if (error) return <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{error}</p>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-950">Choose a storefront theme</h1>
        <p className="mt-2 text-sm text-muted-foreground">Your published storefront stays live while you edit this draft.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
{STOREFRONT_THEMES.map((theme) => (
            <ThemeCard
              key={theme.id}
              themeId={theme.id}
              selected={selectedTheme === theme.id}
              onSelect={() => setSelectedTheme(theme.id)}
              onPreview={() => handlePreview(theme.id)}
              onUse={() => handleUseTheme(theme.id)}
            />
          ))}
      </div>
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="outline" onClick={() => router.push('/dashboard/storefront/editor')}>Back to editor</Button>
        <Button onClick={() => selectedTheme && handleUseTheme(selectedTheme)} disabled={!selectedTheme || isSaving}>
          {isSaving ? 'Saving…' : 'Continue with this theme'}
        </Button>
      </div>
    </div>
  );
}
