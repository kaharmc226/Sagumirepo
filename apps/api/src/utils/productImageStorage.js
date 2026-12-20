import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { env } from '../config/env.js';
import { supabase } from '../config/supabase.js';
import { MAX_FILE_SIZE_BYTES } from '../middleware/upload.js';
import { AppError } from './AppError.js';

export const PRODUCT_IMAGE_SIZE = 800;

let bucketReadyPromise = null;

/**
 * Ensure the public product-images bucket exists in Supabase Storage (cached across requests).
 */
export async function ensureProductImagesBucket() {
  if (!bucketReadyPromise) {
    bucketReadyPromise = (async () => {
      const bucketName = env.supabaseProductImagesBucket;
      const { data: existing, error: getError } = await supabase.storage.getBucket(bucketName);

      if (existing && !getError) {
        return existing;
      }

      const { data: created, error: createError } = await supabase.storage.createBucket(bucketName, {
        public: true,
        fileSizeLimit: MAX_FILE_SIZE_BYTES,
        allowedMimeTypes: ['image/webp', 'image/jpeg', 'image/png'],
      });

      if (createError) {
        const msg = String(createError.message || '').toLowerCase();
        const isAlreadyExists =
          createError.statusCode === '409' ||
          createError.status === 409 ||
          msg.includes('already exists');

        if (!isAlreadyExists) {
          bucketReadyPromise = null;
          throw createError;
        }
      }

      return created || existing || { name: bucketName };
    })().catch((err) => {
      bucketReadyPromise = null;
      throw err;
    });
  }

  return bucketReadyPromise;
}

/**
 * Auto-orient, center-crop to 800x800 (1:1), and convert an image buffer to WebP.
 */
export async function normalizeProductImage(buffer) {
  try {
    const { data, info } = await sharp(buffer)
      .rotate()
      .resize(PRODUCT_IMAGE_SIZE, PRODUCT_IMAGE_SIZE, {
        fit: 'cover',
        position: 'attention',
      })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });

    return {
      buffer: data,
      width: info.width,
      height: info.height,
      format: 'webp',
      sizeBytes: info.size,
    };
  } catch {
    throw new AppError(400, 'INVALID_FILE_TYPE', 'File gambar tidak valid atau rusak');
  }
}

/**
 * Normalize and upload a product photo to the public product-images bucket.
 */
export async function uploadNormalizedProductImage(rawBuffer) {
  const normalized = await normalizeProductImage(rawBuffer);
  await ensureProductImagesBucket();

  const bucketName = env.supabaseProductImagesBucket;
  const filePath = `products/${randomUUID()}.webp`;

  const { error: uploadError } = await supabase.storage
    .from(bucketName)
    .upload(filePath, normalized.buffer, {
      contentType: 'image/webp',
      cacheControl: '31536000',
      upsert: false,
    });

  if (uploadError) {
    console.error('[Supabase] uploadNormalizedProductImage:', uploadError);
    throw new AppError(500, 'INTERNAL_ERROR', 'Gagal mengunggah foto produk');
  }

  const { data: publicUrlData } = supabase.storage.from(bucketName).getPublicUrl(filePath);

  return {
    filePath,
    imageUrl: publicUrlData.publicUrl,
    width: normalized.width,
    height: normalized.height,
    format: normalized.format,
    sizeBytes: normalized.sizeBytes,
  };
}

/**
 * Extract relative storage path when an image URL points to our managed product-images public bucket.
 */
export function extractManagedProductImagePath(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') return null;

  const baseUrl = env.supabaseUrl.replace(/\/$/, '');
  const prefix = `${baseUrl}/storage/v1/object/public/${env.supabaseProductImagesBucket}/`;
  if (!imageUrl.startsWith(prefix)) {
    return null;
  }

  const rawPath = imageUrl.slice(prefix.length).split('?')[0];
  return rawPath ? decodeURIComponent(rawPath) : null;
}

/**
 * Best-effort cleanup of an old managed product image from Supabase Storage (never throws).
 */
export async function removeProductImageIfManaged(imageUrl) {
  const filePath = extractManagedProductImagePath(imageUrl);
  if (!filePath) return false;

  try {
    const { error } = await supabase.storage
      .from(env.supabaseProductImagesBucket)
      .remove([filePath]);

    if (error) {
      console.warn('[Supabase] removeProductImageIfManaged:', error.message || error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[Supabase] removeProductImageIfManaged:', err?.message || err);
    return false;
  }
}

