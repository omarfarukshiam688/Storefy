'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

export function ThemePreviewActions({ 
  tenantId, 
  backUrl = '/dashboard/storefront/themes',
  backLabel = 'Back to themes',
  showBack = true
}: { 
  tenantId: string;
  backUrl?: string;
  backLabel?: string;
  showBack?: boolean;
}) {
  const router = useRouter();
  const [isPublishing, setIsPublishing] = React.useState(false);

  const publish = async () => {
    if (!window.confirm('Publish this storefront draft now? It will replace the current public theme and content for your store.')) return;
    setIsPublishing(true);
    try {
      const response = await fetch(`/api/tenants/${tenantId}/storefront/theme/publish`, { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Publish failed');
      toast.success('Storefront published');
      router.push('/dashboard/storefront');
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Publish failed. Your current live storefront is unchanged.');
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      {showBack && (
        <Button variant="outline" onClick={() => router.push(backUrl)}>{backLabel}</Button>
      )}
      <Button onClick={publish} disabled={isPublishing}>{isPublishing ? 'Publishing…' : 'Publish storefront'}</Button>
    </div>
  );
}
