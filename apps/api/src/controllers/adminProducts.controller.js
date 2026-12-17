import { supabase } from '../config/supabase.js';
import { detectImageMime } from '../middleware/upload.js';
import { AppError } from '../utils/AppError.js';
import {
  removeProductImageIfManaged,
  uploadNormalizedProductImage,
} from '../utils/productImageStorage.js';

const PRODUCT_FIELDS =
  'id, name, slug, description, price, image_url, stock, is_available, created_at, updated_at';

function toSlug(name) {
  const cleaned = String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || `produk-${Date.now()}`;
}

export async function uploadAdminProductImage(req, res, next) {
  try {
    if (!req.file) {
      throw new AppError(400, 'VALIDATION_ERROR', 'File foto produk wajib diunggah', [
        { field: 'file', message: 'File wajib diunggah' },
      ]);
    }

    const detectedMime = detectImageMime(req.file.buffer);
    if (!detectedMime) {
      throw new AppError(400, 'INVALID_FILE_TYPE', 'Format file harus JPG, PNG, atau WebP');
    }

    const uploaded = await uploadNormalizedProductImage(req.file.buffer);

    res.status(201).json({
      success: true,
      data: {
        image_url: uploaded.imageUrl,
        file_path: uploaded.filePath,
        width: uploaded.width,
        height: uploaded.height,
        format: uploaded.format,
        size_bytes: uploaded.sizeBytes,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function listAdminProducts(_req, res, next) {
  try {
    const { data, error } = await supabase
      .from('products')
      .select(PRODUCT_FIELDS)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('[Supabase] listAdminProducts:', error);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal mengambil daftar produk');
    }

    res.json({
      success: true,
      data: data || [],
    });
  } catch (err) {
    next(err);
  }
}

export async function createAdminProduct(req, res, next) {
  try {
    const { name, slug, description, price, stock, image_url, is_available } = req.body;
    const resolvedSlug = slug || toSlug(name);

    const payload = {
      name,
      slug: resolvedSlug,
      description: description ? description : null,
      price,
      image_url: image_url ? image_url : null,
      is_available: is_available !== undefined ? is_available : true,
    };

    if (stock !== undefined) {
      payload.stock = stock;
    }

    const { data, error } = await supabase
      .from('products')
      .insert(payload)
      .select(PRODUCT_FIELDS)
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new AppError(400, 'VALIDATION_ERROR', 'Slug produk sudah digunakan', [
          { field: 'slug', message: 'Slug produk sudah digunakan' },
        ]);
      }
      console.error('[Supabase] createAdminProduct:', error);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal menambahkan produk baru');
    }

    res.status(201).json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateAdminProduct(req, res, next) {
  try {
    const { id } = req.params;
    const updates = {
      updated_at: new Date().toISOString(),
    };

    let previousImageUrl = null;
    if (req.body.image_url !== undefined) {
      const { data: existingBefore, error: findError } = await supabase
        .from('products')
        .select('image_url')
        .eq('id', id)
        .maybeSingle();

      if (findError) {
        console.error('[Supabase] updateAdminProduct.find:', findError);
        throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memeriksa produk');
      }
      previousImageUrl = existingBefore?.image_url || null;
    }

    const allowedFields = ['name', 'slug', 'description', 'price', 'stock', 'image_url', 'is_available'];
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        if ((field === 'description' || field === 'image_url') && req.body[field] === '') {
          updates[field] = null;
        } else {
          updates[field] = req.body[field];
        }
      }
    }

    const { data, error } = await supabase
      .from('products')
      .update(updates)
      .eq('id', id)
      .select(PRODUCT_FIELDS)
      .maybeSingle();

    if (error) {
      if (error.code === '23505') {
        throw new AppError(400, 'VALIDATION_ERROR', 'Slug produk sudah digunakan', [
          { field: 'slug', message: 'Slug produk sudah digunakan' },
        ]);
      }
      console.error('[Supabase] updateAdminProduct:', error);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memperbarui produk');
    }

    if (!data) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Produk tidak ditemukan');
    }

    if (req.body.image_url !== undefined && previousImageUrl && previousImageUrl !== data.image_url) {
      await removeProductImageIfManaged(previousImageUrl);
    }

    res.json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteAdminProduct(req, res, next) {
  try {
    const { id } = req.params;

    const { data: existing, error: findError } = await supabase
      .from('products')
      .select('id, name, image_url')
      .eq('id', id)
      .maybeSingle();

    if (findError) {
      console.error('[Supabase] deleteAdminProduct.find:', findError);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memeriksa produk');
    }

    if (!existing) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Produk tidak ditemukan');
    }

    const { count, error: refError } = await supabase
      .from('order_items')
      .select('id', { count: 'exact', head: true })
      .eq('product_id', id);

    if (refError) {
      console.error('[Supabase] deleteAdminProduct.refCheck:', refError);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memeriksa riwayat pesanan produk');
    }

    if (count && count > 0) {
      const { data: deactivated, error: deactivateError } = await supabase
        .from('products')
        .update({
          is_available: false,
          stock: 0,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select(PRODUCT_FIELDS)
        .single();

      if (deactivateError) {
        console.error('[Supabase] deleteAdminProduct.deactivate:', deactivateError);
        throw new AppError(500, 'INTERNAL_ERROR', 'Gagal menonaktifkan produk');
      }

      return res.json({
        success: true,
        data: {
          action: 'deactivated',
          product: deactivated,
          message:
            'Produk pernah dipesan pelanggan, jadi dinonaktifkan dan stok diatur ke 0 agar riwayat pesanan tetap aman.',
        },
      });
    }

    const { error: deleteError } = await supabase.from('products').delete().eq('id', id);

    if (deleteError) {
      console.error('[Supabase] deleteAdminProduct.delete:', deleteError);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal menghapus produk');
    }

    if (existing.image_url) {
      await removeProductImageIfManaged(existing.image_url);
    }

    return res.json({
      success: true,
      data: {
        action: 'deleted',
        id,
        message: 'Produk berhasil dihapus permanen.',
      },
    });
  } catch (err) {
    next(err);
  }
}

