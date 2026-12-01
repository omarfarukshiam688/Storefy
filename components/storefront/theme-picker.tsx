'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ThemeCard } from '@/components/storefront/theme-card';
import { STOREFRONT_THEMES, type StorefrontThemeId } from '@/lib/storefront/themes';

export function StorefrontThemePicker({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  const [selectedTheme, setSelectedTheme] = React.useState<StorefrontThemeId | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [showThemePopup, setShowThemePopup] = React.useState(false);
  const [lockedThemeId, setLockedThemeId] = React.useState<StorefrontThemeId | null>(null);
  const [approvedThemes, setApprovedThemes] = React.useState<StorefrontThemeId[]>([]);

  React.useEffect(() => {
    let active = true;
    fetch(`/api/tenants/${tenantId}/storefront/theme`)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Failed to load theme choices');
        if (!active) return;
        setSelectedTheme(result.config.theme_id as StorefrontThemeId);
        setApprovedThemes(result.approvedThemes as StorefrontThemeId[]);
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

  const isThemeApproved = (themeId: StorefrontThemeId): boolean => {
    return approvedThemes.includes(themeId);
  };

  const handleThemeSelect = (themeId: StorefrontThemeId) => {
    if (!isThemeApproved(themeId)) {
      setLockedThemeId(themeId);
      setShowThemePopup(true);
      return;
    }
    setSelectedTheme(themeId);
  };

  const closeThemePopup = () => {
    setShowThemePopup(false);
    setLockedThemeId(null);
  };

  const upgradePlan = () => {
    router.push('/dashboard/billing');
    closeThemePopup();
  };

  if (isLoading) return <p className="py-12 text-center text-sm text-muted-foreground">Loading themes…</p>;
  if (error) return <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{error}</p>;

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
          Choose a storefront theme
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your published storefront stays live while you edit this draft.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {STOREFRONT_THEMES.map((theme) => (
          <ThemeCard
            key={theme.id}
            themeId={theme.id}
            selected={selectedTheme === theme.id}
            onSelect={() => handleThemeSelect(theme.id)}
            onPreview={() => handlePreview(theme.id)}
            onUse={() => {
              if (!isThemeApproved(theme.id)) {
                setLockedThemeId(theme.id);
                setShowThemePopup(true);
                return;
              }
              router.push(`/dashboard/storefront/editor?theme=${theme.id}`);
            }}
          />
        ))}
      </div>
      {showThemePopup && lockedThemeId && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg p-8 w-full max-w-md shadow-2xl">
            <h2 className="text-xl font-bold text-slate-900 mb-6">
              Theme not available for your plan
            </h2>
            <p className="text-slate-600 mb-8">
              Upgrade your plan to Growth or Business to use this theme and all premium themes.
            </p>
            <div className="flex gap-3">
              <Button
                variant="default"
                onClick={upgradePlan}
              >
                Upgrade plan
              </Button>
              <Button
                variant="outline"
                onClick={closeThemePopup}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="outline" onClick={() => router.push('/dashboard/storefront/editor')}>
          Back to editor
        </Button>
        <Button
          onClick={() => selectedTheme && router.push(`/dashboard/storefront/editor?theme=${selectedTheme}`)}
          disabled={!selectedTheme || isSaving}
        >
          {isSaving ? 'Saving…' : 'Continue with this theme'}
        </Button>
      </div>
    </div>
  );
}