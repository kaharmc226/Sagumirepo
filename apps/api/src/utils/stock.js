import { supabase } from '../config/supabase.js';
import { AppError } from './AppError.js';

/**
 * Restore (add) stock for a list of { productId, qty } items using an optimistic CAS retry loop.
 */
export async function restoreProductStocks(items, supabaseClient = supabase) {
  for (const { productId, qty } of items) {
    if (!productId || !qty || qty <= 0) continue;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { data: product, error: fetchError } = await supabaseClient
        .from('products')
        .select('id, stock')
        .eq('id', productId)
        .maybeSingle();

      if (fetchError) {
        console.error('[Supabase] restoreProductStocks.fetch:', fetchError);
        break;
      }

      if (!product || typeof product.stock !== 'number') {
        break;
      }

      const { data: updated, error: updateError } = await supabaseClient
        .from('products')
        .update({
          stock: product.stock + qty,
          updated_at: new Date().toISOString(),
        })
        .eq('id', productId)
        .eq('stock', product.stock)
        .select('id')
        .maybeSingle();

      if (updateError) {
        console.error('[Supabase] restoreProductStocks.update:', updateError);
        break;
      }

      if (updated) {
        break;
      }
    }
  }
}

/**
 * Atomically deduct stock for validated order items; rolls back partial deductions on mismatch.
 */
export async function deductProductStocks(
  productIds,
  qtyByProductId,
  productMap,
  supabaseClient = supabase,
) {
  const deducted = [];

  for (const productId of productIds) {
    const product = productMap.get(productId);
    if (!product || typeof product.stock !== 'number') {
      continue;
    }

    const qty = qtyByProductId.get(productId);
    const nextStock = product.stock - qty;

    const { data: updated, error } = await supabaseClient
      .from('products')
      .update({
        stock: nextStock,
        updated_at: new Date().toISOString(),
      })
      .eq('id', productId)
      .eq('is_available', true)
      .eq('stock', product.stock)
      .gte('stock', qty)
      .select('id, stock')
      .maybeSingle();

    if (error) {
      await restoreProductStocks(deducted, supabaseClient);
      console.error('[Supabase] deductProductStocks:', error);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memperbarui stok produk');
    }

    if (!updated) {
      await restoreProductStocks(deducted, supabaseClient);
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Stok produk "${product.name}" baru saja berubah dan tidak mencukupi`,
        [{ field: 'items', message: `Stok produk "${product.name}" tidak mencukupi` }],
      );
    }

    deducted.push({ productId, qty });
  }

  return deducted;
}

