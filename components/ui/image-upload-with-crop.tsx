'use client';

import * as React from 'react';
import { Upload, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { ImageCropper, type CropData } from './image-cropper';

export type { CropData };

interface ImageUploadWithCropProps {
  onUpload: (file: File, crop: CropData) => Promise<{ url: string; path: string; crop: CropData }>;
  accept?: string;
  maxSizeMB?: number;
  aspectRatio?: number;
  initialImage?: string;
  initialCrop?: CropData;
  onRemove?: () => void;
  disabled?: boolean;
  className?: string;
  uploadLabel?: string;
  cropLabel?: string;
}

export function ImageUploadWithCrop({
  onUpload,
  accept = 'image/jpeg,image/png,image/webp,image/gif',
  maxSizeMB = 5,
  aspectRatio = 16 / 9,
  initialImage,
  initialCrop = { x: 0, y: 0, scale: 1, rotation: 0 },
  onRemove,
  disabled = false,
  className = '',
  uploadLabel = 'Upload image',
  cropLabel = 'Crop & focus',
}: ImageUploadWithCropProps) {
  const [stage, setStage] = React.useState<'upload' | 'crop' | 'preview'>(
    initialImage ? 'preview' : 'upload'
  );
  const [file, setFile] = React.useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(initialImage || null);
  const [crop, setCrop] = React.useState<CropData>(initialCrop);
  const [error, setError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleFileSelect = (selectedFile: File | null) => {
    if (!selectedFile) return;
    
    if (selectedFile.size > maxSizeMB * 1024 * 1024) {
      setError(`File size exceeds ${maxSizeMB} MB limit`);
      return;
    }
    
    if (!accept.split(',').some(type => selectedFile.type.match(type.replace('*', '.*')))) {
      setError('Unsupported file type');
      return;
    }
    
    setError(null);
    setFile(selectedFile);
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    setStage('crop');
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0] || null;
    handleFileSelect(selectedFile);
    if (e.target) e.target.value = '';
  };

  const handleCropConfirm = async (blob: Blob, cropData: CropData) => {
    if (!file) return;
    setError(null);
    try {
      const result = await onUpload(file, cropData);
      setPreviewUrl(result.url);
      setStage('preview');
      URL.revokeObjectURL(previewUrl || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    }
  };

  const handleCropCancel = () => {
    if (file && previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setFile(null);
    setPreviewUrl(initialImage || null);
    setStage(initialImage ? 'preview' : 'upload');
    setCrop(initialCrop);
  };

  const handleRemove = () => {
    if (previewUrl && !initialImage) {
      URL.revokeObjectURL(previewUrl);
    }
    setFile(null);
    setPreviewUrl(null);
    setStage('upload');
    setCrop(initialCrop);
    onRemove?.();
  };

  const handleChangeImage = () => {
    if (previewUrl && !initialImage) {
      URL.revokeObjectURL(previewUrl);
    }
    setFile(null);
    setPreviewUrl(null);
    setStage('upload');
    setCrop(initialCrop);
  };

  if (stage === 'upload') {
    return (
      <div className={className}>
        <div className="flex flex-col items-center justify-center w-full min-h-[200px] rounded-xl border-2 border-dashed border-border p-6 cursor-pointer transition-colors hover:border-primary/50 hover:bg-primary/5" role="button" tabIndex={0} onClick={() => fileInputRef.current?.click()} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && fileInputRef.current?.click()}>
          <input
            ref={fileInputRef}
            type="file"
            accept={accept}
            onChange={handleFileInputChange}
            disabled={disabled}
            className="sr-only"
            aria-label={uploadLabel}
          />
          <Upload className="h-12 w-12 text-muted-foreground mb-3" />
          <p className="text-base font-medium text-foreground">{uploadLabel}</p>
          <p className="text-xs text-muted-foreground mt-1">JPEG, PNG, WebP, GIF (max {maxSizeMB}MB)</p>
        </div>
        {error && <p className="mt-2 text-sm text-destructive text-center">{error}</p>}
      </div>
    );
  }

  if (stage === 'crop') {
    return (
      <div className={className}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">{cropLabel}</h3>
          <button
            type="button"
            onClick={handleCropCancel}
            className="p-2 text-muted-foreground hover:text-foreground rounded-lg hover:bg-accent transition-colors"
            aria-label="Cancel crop"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <ImageCropper
          src={previewUrl!}
          aspectRatio={aspectRatio}
          initialCrop={crop}
          onCropChange={setCrop}
          onConfirm={handleCropConfirm}
          onCancel={handleCropCancel}
        />
        {error && <p className="mt-2 text-sm text-destructive text-center">{error}</p>}
      </div>
    );
  }

  // Preview stage
  return (
    <div className={className}>
      <div className="relative">
        <div className="relative rounded-xl overflow-hidden bg-white">
          <img
            src={previewUrl!}
            alt="Preview"
            className="w-full h-48 object-cover"
          />
          <div className="absolute top-2 right-2 flex gap-1">
            <button
              type="button"
              onClick={handleChangeImage}
              className="p-2 text-white/90 hover:text-white bg-black/50 rounded-lg hover:bg-black/70 transition-colors"
              aria-label="Change image"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            {onRemove && (
              <button
                type="button"
                onClick={handleRemove}
                className="p-2 text-white/90 hover:text-white bg-red-500/80 rounded-lg hover:bg-red-600 transition-colors"
                aria-label="Remove image"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Image ready</span>
          <button
            type="button"
            onClick={handleChangeImage}
            className="text-sm font-medium text-primary hover:text-primary/80"
          >
            Change
            <ChevronRight className="h-4 w-4 ml-1 inline" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function ImageUploadWithCropField({
  label,
  ...props
}: ImageUploadWithCropProps & { label: string }) {
  return (
    <div className="space-y-2">
      <label className="text-sm font-medium">{label}</label>
      <ImageUploadWithCrop {...props} />
    </div>
  );
}