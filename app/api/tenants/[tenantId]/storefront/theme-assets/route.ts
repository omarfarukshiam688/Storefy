import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireTenantAdmin } from '@/lib/auth/tenant';
import { handleAuthError } from '@/lib/auth/errors';
import {
  createStoreAssetRecord,
  deleteStoreAssetFile,
  deleteStoreAssetRecord,
  detectImageType,
  finalizeStorageReservation,
  getStoreAssetSignedUrl,
  releaseStorageReservation,
  reserveStorageQuota,
  sanitizeOriginalFilename,
  uploadStoreAssetFile,
} from '@/lib/storage';
import { createServiceClient } from '@/lib/supabase/admin';

const imageSectionSchema = z.enum(['hero', 'about_us', 'logo', 'favicon']);
const cropSchema = z.object({
  crop_x: z.number().min(-1).max(1).optional(),
  crop_y: z.number().min(-1).max(1).optional(),
  crop_scale: z.number().min(0.5).max(5).optional(),
  crop_rotation: z.number().int().min(0).max(270).optional(),
}).optional();

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ tenantId: string }> },
) {
  try {
    const { tenantId } = await params;
    await requireTenantAdmin(tenantId);
    const path = new URL(request.url).searchParams.get('path');
    if (!path || !path.startsWith(`tenant/${tenantId}/branding/`)) {
      return NextResponse.json({ error: 'Invalid storefront image path' }, { status: 400 });
    }

    const supabase = createServiceClient();
    const { data: asset, error } = await supabase
      .from('store_assets')
      .select('storage_path, asset_type')
      .eq('tenant_id', tenantId)
      .eq('storage_path', path)
      .maybeSingle();
    if (error || !asset || !['theme', 'hero', 'about', 'logo', 'favicon'].includes(asset.asset_type)) {
      return NextResponse.json({ error: 'Storefront image not found' }, { status: 404 });
    }

    const signedUrl = await getStoreAssetSignedUrl(path, 3600);
    if (!signedUrl) return NextResponse.json({ error: 'Failed to generate signed URL' }, { status: 500 });
    return NextResponse.json({ signed_url: signedUrl });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    console.error('Storefront theme image resolution error:', error);
    return NextResponse.json({ error: 'Failed to load storefront image' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ tenantId: string }> },
) {
  try {
    const { tenantId } = await params;
    await requireTenantAdmin(tenantId);

    const formData = await request.formData();
    const file = formData.get('file');
    const section = imageSectionSchema.safeParse(formData.get('section'));
    const cropData = cropSchema.safeParse(formData.get('crop') ? JSON.parse(formData.get('crop') as string) : undefined);
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: 'File is required' }, { status: 400 });
    }
    if (!section.success) {
      return NextResponse.json({ error: 'Unsupported image section' }, { status: 400 });
    }
    if (!cropData.success) {
      return NextResponse.json({ error: 'Invalid crop data' }, { status: 400 });
    }
    if (file.size === 0) return NextResponse.json({ error: 'File is empty' }, { status: 400 });
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: 'File size exceeds 5 MB limit' }, { status: 413 });
    }

    const detected = detectImageType(await file.arrayBuffer());
    if (!detected || detected.mimeType === 'image/svg+xml') {
      return NextResponse.json({ error: 'Unsupported image type. Allowed: JPEG, PNG, WebP, GIF' }, { status: 415 });
    }

    const imageId = crypto.randomUUID();
    const storagePath = `tenant/${tenantId}/branding/themes/${imageId}.${detected.extension}`;
    const objectKey = `store-asset:theme:${tenantId}:${imageId}`;
    const reservation = await reserveStorageQuota({
      tenantId,
      bucketId: 'store-assets',
      storagePath,
      objectKey,
      bytes: file.size,
    });
    if (!reservation.success) {
      const status = reservation.error_code === 'QUOTA_EXCEEDED' ? 413 : 503;
      return NextResponse.json({ error: reservation.error ?? 'Storage quota reservation failed' }, { status });
    }

    const uploaded = await uploadStoreAssetFile(file, storagePath, detected.mimeType);
    if (uploaded.error) {
      const released = await releaseStorageReservation(tenantId, objectKey, 'theme_upload_failed');
      if (!released.success) console.error('Theme upload reservation release failed:', released.error);
      return NextResponse.json({ error: `Upload failed: ${uploaded.error.message}` }, { status: 500 });
    }

    const signedUrl = await getStoreAssetSignedUrl(storagePath, 3600);
    if (!signedUrl) {
      const deleted = await deleteStoreAssetFile(storagePath);
      const released = await releaseStorageReservation(tenantId, objectKey, 'theme_signed_url_failed');
      if (deleted.error || !released.success) {
        console.error('Theme image upload cleanup failed:', deleted.error?.message ?? released.error);
      }
      return NextResponse.json({ error: 'Failed to prepare image preview; upload was not saved to the draft' }, { status: 500 });
    }

    try {
      await createStoreAssetRecord(tenantId, {
        storage_path: storagePath,
        asset_type: 'theme',
        file_size: file.size,
        mime_type: detected.mimeType,
        original_filename: sanitizeOriginalFilename(file.name),
        crop: cropData.data,
      });
    } catch (error) {
      const deleted = await deleteStoreAssetFile(storagePath);
      const released = await releaseStorageReservation(tenantId, objectKey, 'theme_asset_record_failed');
      if (deleted.error || !released.success) {
        console.error('Theme asset record cleanup failed:', deleted.error?.message ?? released.error);
      }
      throw error;
    }

    const finalized = await finalizeStorageReservation(tenantId, objectKey, file.size);
    if (!finalized.success) {
      try {
        await deleteStoreAssetRecord(tenantId, storagePath);
      } catch (cleanupError) {
        console.error('Theme image record cleanup failed:', cleanupError);
      }
      const deleted = await deleteStoreAssetFile(storagePath);
      const released = await releaseStorageReservation(tenantId, objectKey, 'theme_asset_finalize_failed');
      if (deleted.error || !released.success) {
        console.error('Theme image upload compensation failed:', deleted.error?.message ?? released.error);
      }
      return NextResponse.json({ error: finalized.error ?? 'Failed to finalize storage accounting' }, { status: 500 });
    }

    return NextResponse.json({ image_path: storagePath, signed_url: signedUrl });
  } catch (error) {
    const authResponse = handleAuthError(error);
    if (authResponse) return authResponse;
    console.error('Storefront theme image upload error:', error);
    return NextResponse.json({ error: 'Failed to upload storefront image' }, { status: 500 });
  }
}
