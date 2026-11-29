'use client';

import * as React from 'react';
import { useState, useCallback, useEffect, useImperativeHandle, forwardRef } from 'react';
import { Image, Trash2, Star, ArrowUp, ArrowDown, X, Loader2, AlertCircle, Check, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { updateProductImage, deleteProductImage, reorderProductImages, uploadProductImage } from '@/lib/products/image-client';
import { ImageUploadWithCrop, type CropData } from '@/components/ui/image-upload-with-crop';
import type { ProductImage } from '@/types';

interface ProductImageManagerProps {
  productId?: string;
  initialImages: ProductImage[];
  disabled?: boolean;
  onImagesChange?: (images: ProductImage[]) => void;
}

interface PendingImage {
  id: string;
  file: File;
  crop: CropData;
  previewUrl: string;
}

export const ProductImageManager = forwardRef<ProductImageManagerHandle, ProductImageManagerProps>(
  ({ productId, initialImages, disabled, onImagesChange }, ref) => {
  const [images, setImages] = useState<ProductImage[]>(initialImages);
  const [pendingImages, setPendingImages] = useState<PendingImage[]>([]);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [isReordering, setIsReordering] = useState(false);
  const [uploadingImage, setUploadingImage] = useState<PendingImage | null>(null);
  console.log('[DIAGNOSTIC] product-image-manager.tsx initialImages count:', initialImages.length, 'images count:', images.length);

  useEffect(() => {
    console.log('[DIAGNOSTIC] product-image-manager.tsx useEffect initialImages count:', initialImages.length, 'current images count:', images.length);
    setImages(initialImages);
  }, [initialImages, images.length]);

  const notifyChange = useCallback(() => {
    const allImages = [...images, ...pendingImages.map(p => ({
      id: p.id,
      tenant_id: '',
      product_id: productId || '',
      storage_path: '',
      url: p.previewUrl,
      display_order: images.length + pendingImages.indexOf(p),
      is_primary: false,
      alt_text: null,
      mime_type: p.file.type,
      file_size: p.file.size,
      width: null,
      height: null,
      original_filename: p.file.name,
      crop_x: p.crop.x,
      crop_y: p.crop.y,
      crop_scale: p.crop.scale,
      crop_rotation: p.crop.rotation,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }))];
    onImagesChange?.(allImages);
  }, [images, pendingImages, onImagesChange, productId]);

  const handleUploadCancel = useCallback(() => {
    if (uploadingImage) {
      URL.revokeObjectURL(uploadingImage.previewUrl);
    }
    setUploadingImage(null);
  }, [uploadingImage]);

  const handleSetPrimary = useCallback(async (imageId: string) => {
    try {
      await updateProductImage(imageId, { is_primary: true });
      setImages(prev => prev.map(img => ({ ...img, is_primary: img.id === imageId })));
      notifyChange();
      toast.success('Primary image updated');
    } catch (err) {
      console.error('Set primary failed:', err);
      toast.error('Failed to set primary image');
    }
  }, [notifyChange]);

  const handleDelete = useCallback(async (imageId: string) => {
    const confirmDelete = window.confirm('Delete this image? This action cannot be undone.');
    if (!confirmDelete) return;

    try {
      const result = await deleteProductImage(imageId);
      if (!result.storageDeleted) {
        toast.error('Image record deleted but storage cleanup failed. Please contact support.');
      } else {
        toast.success('Image deleted');
      }
      setImages(prev => prev.filter(img => img.id !== imageId));
      notifyChange();
    } catch (err) {
      console.error('Delete failed:', err);
      toast.error('Failed to delete image');
    }
  }, [notifyChange]);

  const handleAltTextChange = useCallback(async (imageId: string, altText: string) => {
    setImages(prev => prev.map(img => img.id === imageId ? { ...img, alt_text: altText } : img));
    try {
      await updateProductImage(imageId, { alt_text: altText });
    } catch (err) {
      console.error('Alt text update failed:', err);
      toast.error('Failed to update alt text');
    }
  }, []);

  // Reorder handlers
  const handleDragStart = useCallback((e: React.DragEvent, index: number) => {
    e.dataTransfer.effectAllowed = 'move';
    setDraggedIndex(index);
  }, []);

  const handleDragOverItem = useCallback((e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverIndex(index);
  }, []);

  const handleDropItem = useCallback(async (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    setDragOverIndex(null);
    if (draggedIndex === null || draggedIndex === dropIndex) {
      setDraggedIndex(null);
      return;
    }

    const newImages = [...images];
    const [removed] = newImages.splice(draggedIndex, 1);
    newImages.splice(dropIndex, 0, removed);

    setImages(newImages);
    notifyChange();
    setDraggedIndex(null);

    if (productId) {
      try {
        setIsReordering(true);
        await reorderProductImages(productId, newImages.map(img => img.id));
      } catch (err) {
        console.error('Reorder failed:', err);
        toast.error('Failed to reorder images');
        setImages(images);
        notifyChange();
      } finally {
        setIsReordering(false);
      }
    }
  }, [images, draggedIndex, productId, notifyChange]);

  const moveImage = useCallback(async (index: number, direction: 'up' | 'down') => {
    if (index < 0 || index >= images.length) return;
    const newIndex = direction === 'up' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= images.length) return;

    const newImages = [...images];
    const [removed] = newImages.splice(index, 1);
    newImages.splice(newIndex, 0, removed);

    setImages(newImages);
    notifyChange();

    if (productId) {
      try {
        setIsReordering(true);
        await reorderProductImages(productId, newImages.map(img => img.id));
      } catch (err) {
        console.error('Reorder failed:', err);
        toast.error('Failed to reorder images');
        setImages(images);
        notifyChange();
      } finally {
        setIsReordering(false);
      }
    }
  }, [images, productId, notifyChange]);

  const handleUpload = useCallback(async (file: File, crop: CropData) => {
    const previewUrl = URL.createObjectURL(file);
    const newPending: PendingImage = {
      id: crypto.randomUUID(),
      file,
      crop,
      previewUrl,
    };
    setUploadingImage(newPending);

    if (productId) {
      // Edit mode: upload immediately
      try {
        const apiCrop = {
          crop_x: crop.x,
          crop_y: crop.y,
          crop_scale: crop.scale,
          crop_rotation: crop.rotation,
        };
        const uploadedImage = await uploadProductImage(productId, file, undefined, apiCrop);
        setImages(prev => [...prev, uploadedImage]);
        toast.success('Image uploaded successfully');
        return { url: uploadedImage.url || '', path: uploadedImage.storage_path || '', crop };
      } catch (err) {
        console.error('Upload failed:', err);
        toast.error(err instanceof Error ? err.message : 'Failed to upload image');
        throw err;
      } finally {
        setUploadingImage(null);
        URL.revokeObjectURL(previewUrl);
        notifyChange();
      }
    } else {
      // Create mode: store as pending
      setPendingImages(prev => [...prev, newPending]);
      toast.success('Image added (will upload after product creation)');
      notifyChange();
      setUploadingImage(null);
      URL.revokeObjectURL(previewUrl);
      return { url: previewUrl, path: '', crop };
    }
  }, [productId, notifyChange]);

  const uploadPending = useCallback(async (targetProductId: string) => {
    if (pendingImages.length === 0) return { uploaded: 0, failed: 0 };
    let uploaded = 0;
    let failed = 0;

    for (const pending of pendingImages) {
      try {
        const apiCrop = {
          crop_x: pending.crop.x,
          crop_y: pending.crop.y,
          crop_scale: pending.crop.scale,
          crop_rotation: pending.crop.rotation,
        };
        const uploadedImage = await uploadProductImage(targetProductId, pending.file, undefined, apiCrop);
        setImages(prev => [...prev, uploadedImage]);
        URL.revokeObjectURL(pending.previewUrl);
        uploaded++;
      } catch (err) {
        console.error('Upload failed:', err);
        toast.error(`Failed to upload ${pending.file.name}`);
        failed++;
      }
    }

    setPendingImages([]);
    notifyChange();
    return { uploaded, failed };
  }, [pendingImages, notifyChange]);

  const removePendingImage = useCallback((id: string) => {
    setPendingImages(prev => {
      const item = prev.find(p => p.id === id);
      if (item) URL.revokeObjectURL(item.previewUrl);
      return prev.filter(p => p.id !== id);
    });
    notifyChange();
  }, [notifyChange]);

  const allImages = [
    ...images.map(img => ({ ...img, isPending: false })),
    ...pendingImages.map(p => ({
      id: p.id,
      tenant_id: '',
      product_id: productId || '',
      storage_path: '',
      url: p.previewUrl,
      display_order: images.length + pendingImages.indexOf(p),
      is_primary: false,
      alt_text: null,
      mime_type: p.file.type,
      file_size: p.file.size,
      width: null,
      height: null,
      original_filename: p.file.name,
      crop_x: p.crop.x,
      crop_y: p.crop.y,
      crop_scale: p.crop.scale,
      crop_rotation: p.crop.rotation,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      isPending: true,
    })),
  ];

  useImperativeHandle(ref, () => ({
    uploadPending,
  }), [uploadPending]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold">Product images</h3>
        <div className="text-xs text-muted-foreground">
          {allImages.length}/8 images
        </div>
      </div>

      {/* Upload Area - Single image with crop */}
      {!uploadingImage && allImages.length < 8 && (
        <ImageUploadWithCrop
          onUpload={handleUpload}
          accept="image/jpeg,image/png,image/webp,image/gif"
          maxSizeMB={5}
          aspectRatio={1}
          disabled={disabled || !!uploadingImage}
          uploadLabel="Upload product image"
          cropLabel="Crop & focus product image"
        />
      )}

      {/* Crop/Upload in progress */}
      {uploadingImage && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-medium">Uploading image...</h4>
            <Button variant="ghost" size="sm" onClick={handleUploadCancel} disabled={!!uploadingImage}>
              <X className="h-4 w-4" />
              Cancel
            </Button>
          </div>
          <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-300"
              style={{ width: `${uploadingImage ? 50 : 100}%` }}
            />
          </div>
          {uploadingImage && <p className="text-xs text-muted-foreground text-center">Processing image...</p>}
        </div>
      )}

      {/* Max images reached message */}
      {!uploadingImage && allImages.length >= 8 && (
        <div className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
          <AlertCircle className="mx-auto h-12 w-12 mb-3 opacity-50" />
          <p className="text-sm">Maximum of 8 images reached. Delete an image to upload more.</p>
        </div>
      )}

      {/* Image Grid */}
      {allImages.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {allImages.map((image, index) => (
            <div
              key={image.id}
              draggable={!disabled && !image.isPending}
              onDragStart={e => !disabled && !image.isPending && handleDragStart(e, index)}
              onDragOver={e => !disabled && !image.isPending && handleDragOverItem(e, index)}
              onDrop={e => !disabled && !image.isPending && handleDropItem(e, index)}
              className={cn(
                'relative group rounded-lg border border-border overflow-hidden bg-white',
                'transition-shadow hover:shadow-md',
                dragOverIndex === index && 'border-primary bg-primary/5 ring-2 ring-primary',
                image.isPending && 'opacity-70 ring-1 ring-violet-300',
                disabled && 'opacity-50'
              )}
            >
              <div className="aspect-square relative overflow-hidden">
                {image.url ? (
                    <img
                      src={image.url}
                      alt={image.alt_text || image.original_filename}
                      className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                      loading="lazy"
                      onError={e => { e.currentTarget.style.display = 'none'; }}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-muted">
                      <Image className="h-8 w-8 text-muted-foreground" />
                    </div>
                  )}
                {image.is_primary && !image.isPending && (
                  <div className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-primary/90 px-2 py-0.5 text-white text-xs font-medium">
                    <Star className="h-3 w-3" aria-hidden="true" />
                    Primary
                  </div>
                )}
                {image.isPending && (
                  <div className="absolute top-2 right-2 flex items-center gap-1 rounded-full bg-violet-600/90 px-2 py-0.5 text-white text-xs font-medium">
                    Pending
                  </div>
                )}
              </div>

              <div className="p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground truncate max-w-[80px]">
                    {image.original_filename}
                  </span>
                  {image.is_primary && !image.isPending ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-primary"
                      onClick={() => {}}
                      disabled
                      aria-label="Primary image"
                    >
                      <Check className="h-4 w-4" />
                    </Button>
                  ) : !image.isPending ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => handleSetPrimary(image.id)}
                      disabled={disabled || isReordering}
                      aria-label="Set as primary image"
                    >
                      <Star className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>

                <div className="flex items-center gap-1">
                  {!image.isPending ? (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => moveImage(index, 'up')}
                        disabled={disabled || index === 0 || isReordering}
                        aria-label="Move up"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => moveImage(index, 'down')}
                        disabled={disabled || index === images.length - 1 || isReordering}
                        aria-label="Move down"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </Button>
                      <div className="flex-1" />
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-destructive hover:bg-destructive/10"
                        onClick={() => handleDelete(image.id)}
                        disabled={disabled || isReordering}
                        aria-label="Delete image"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive hover:bg-destructive/10"
                      onClick={() => removePendingImage(image.id)}
                      disabled={disabled}
                      aria-label="Remove image"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>

                {!image.isPending && (
                  <>
                    <Label htmlFor={`alt-${image.id}`} className="text-xs font-medium">
                      Alt text
                    </Label>
                    <Input
                      id={`alt-${image.id}`}
                      type="text"
                      value={image.alt_text || ''}
                      onChange={e => handleAltTextChange(image.id, e.target.value)}
                      placeholder="Accessibility description"
                      disabled={disabled}
                      className="h-9 text-sm"
                    />
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {images.length === 0 && allImages.length < 8 && (
        <div className="rounded-lg border border-dashed p-12 text-center text-muted-foreground">
          <Upload className="mx-auto h-12 w-12 mb-3 opacity-50" />
          <p className="text-sm">No images yet. Upload your first product image above.</p>
        </div>
      )}

      {uploadingImage && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 flex items-center gap-4 shadow-xl">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            <span>Uploading image...</span>
          </div>
        </div>
      )}
    </div>
  );
});
ProductImageManager.displayName = 'ProductImageManager';

export type ProductImageManagerHandle = {
  uploadPending: (productId: string) => Promise<{ uploaded: number; failed: number }>;
};