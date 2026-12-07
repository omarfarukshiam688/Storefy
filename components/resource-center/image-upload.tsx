'use client';

import * as React from 'react';
import { useCallback } from 'react';
import { toast } from 'sonner';
import { ImageUploadWithCrop, type CropData } from '@/components/ui/image-upload-with-crop';

interface ResourceCenterImageUploadProps {
  value: string | null;
  onChange: (storagePath: string | null) => void;
  assetType: 'documentation/cover' | 'blog/videos/thumbnail' | 'blog/articles/cover' | 'changelog/release';
  contentId: string;
  label?: string;
  required?: boolean;
  disabled?: boolean;
}

function getAspectRatio(assetType: ResourceCenterImageUploadProps['assetType']): number {
  switch (assetType) {
    case 'blog/videos/thumbnail':
      return 16 / 9;
    case 'documentation/cover':
      return 4 / 3;
    case 'blog/articles/cover':
      return 16 / 9;
    case 'changelog/release':
      return 16 / 9;
    default:
      return 16 / 9;
  }
}

function getUploadLabel(assetType: ResourceCenterImageUploadProps['assetType']): string {
  switch (assetType) {
    case 'blog/videos/thumbnail':
      return 'Upload video thumbnail';
    case 'documentation/cover':
      return 'Upload documentation cover';
    case 'blog/articles/cover':
      return 'Upload article cover';
    case 'changelog/release':
      return 'Upload release image';
    default:
      return 'Upload image';
  }
}

function getCropLabel(assetType: ResourceCenterImageUploadProps['assetType']): string {
  switch (assetType) {
    case 'blog/videos/thumbnail':
      return 'Crop video thumbnail';
    case 'documentation/cover':
      return 'Crop documentation cover';
    case 'blog/articles/cover':
      return 'Crop article cover';
    case 'changelog/release':
      return 'Crop release image';
    default:
      return 'Crop & focus';
  }
}

export function ResourceCenterImageUpload({
  value,
  onChange,
  assetType,
  contentId,
  label,
  required = false,
  disabled = false,
}: ResourceCenterImageUploadProps) {
  const aspectRatio = getAspectRatio(assetType);
  const uploadLabel = getUploadLabel(assetType);
  const cropLabel = getCropLabel(assetType);

  const handleUpload = useCallback(async (file: File, crop: CropData) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('asset_type', assetType);
    formData.append('content_id', contentId);
    formData.append('crop', JSON.stringify(crop));
    if (value) {
      formData.append('old_storage_path', value);
    }

    const response = await fetch('/api/resource-center/upload', {
      method: 'POST',
      body: formData,
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Upload failed');
    }

    onChange(data.storage_path);
    toast.success('Image uploaded successfully');
    
    return { url: data.public_url, path: data.storage_path, crop };
  }, [assetType, contentId, value, onChange]);

  const handleRemove = useCallback(async () => {
    if (!value) return;

    const confirmRemove = window.confirm('Remove this image?');
    if (!confirmRemove) return;

    try {
      const response = await fetch(`/api/resource-center/upload?storage_path=${encodeURIComponent(value)}`, {
        method: 'DELETE',
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Delete failed');
      }

      onChange(null);
      toast.success('Image removed');
    } catch (err) {
      console.error('Delete failed:', err);
      toast.error(err instanceof Error ? err.message : 'Failed to remove image');
    }
  }, [value, onChange]);

  return (
    <div className="space-y-3">
      {label && <label className="text-sm font-medium text-slate-700">{label}{required && <span className="text-red-500 ml-1">*</span>}</label>}

      <ImageUploadWithCrop
        onUpload={handleUpload}
        accept="image/jpeg,image/png,image/webp,image/avif"
        maxSizeMB={5}
        aspectRatio={aspectRatio}
        initialImage={value || undefined}
        onRemove={handleRemove}
        disabled={disabled}
        uploadLabel={uploadLabel}
        cropLabel={cropLabel}
      />

      {required && !value && (
        <p className="text-xs text-red-500">This field is required</p>
      )}
    </div>
  );
}