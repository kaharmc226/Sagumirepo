import { randomBytes } from 'node:crypto';
import { supabase } from '../config/supabase.js';
import { AppError } from '../utils/AppError.js';
import { deductProductStocks, restoreProductStocks } from '../utils/stock.js';
import { notifyOwnersOfNewOrder } from '../services/pushService.js';

const VERCEL_PUSH_FLUSH_TIMEOUT_MS = 3000;

/**
 * Dispatch Owner Web Push notifications: bounded-await on Vercel Serverless so the
 * runtime does not freeze the background promise before delivery, fire-and-forget on Node.
 */
async function dispatchOrderPushNotification(order, items) {
  if (process.env.VERCEL !== '1') {
    void notifyOwnersOfNewOrder(order, items);
    return;
  }

  let timer;
  try {
    const timeoutPromise = new Promise((resolve) => {
      timer = setTimeout(resolve, VERCEL_PUSH_FLUSH_TIMEOUT_MS);
      timer.unref?.();
    });
    await Promise.race([notifyOwnersOfNewOrder(order, items), timeoutPromise]);
  } catch (err) {
    console.error('[Push] dispatchOrderPushNotification:', err);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

/**
 * Generate a daily order reference code with 32-bit random hex entropy.
 */
export function generateReferenceCode() {
  const today = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  const suffix = randomBytes(4).toString('hex').toUpperCase();
  return `SGM-${today}-${suffix}`;
}

/**
 * Create a new customer order with server-side price recalculation and initial status history.
 */
export async function createOrder(req, res, next) {
  try {
    const { customer_name, customer_phone, address, notes, payment_proof_url, items } = req.body;

    const qtyByProductId = new Map();
    for (const item of items) {
      qtyByProductId.set(item.product_id, (qtyByProductId.get(item.product_id) || 0) + item.qty);
    }
    const productIds = Array.from(qtyByProductId.keys());

    const { data: products, error: productsError } = await supabase
      .from('products')
      .select('id, name, price, stock, is_available')
      .in('id', productIds);

    if (productsError) {
      console.error('[Supabase] createOrder.products:', productsError);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memuat data produk');
    }

    const productMap = new Map((products || []).map((p) => [p.id, p]));
    const invalidDetails = [];

    for (const productId of productIds) {
      const product = productMap.get(productId);
      const qty = qtyByProductId.get(productId);
      const hasLimitedStock = product && typeof product.stock === 'number';
      if (!product) {
        invalidDetails.push({
          field: 'items',
          message: `Produk ${productId} tidak ditemukan`,
        });
      } else if (!product.is_available) {
        invalidDetails.push({
          field: 'items',
          message: `Produk "${product.name}" sedang tidak tersedia`,
        });
      } else if (hasLimitedStock && product.stock <= 0) {
        invalidDetails.push({
          field: 'items',
          message: `Produk "${product.name}" sedang tidak tersedia atau stok habis`,
        });
      } else if (hasLimitedStock && product.stock < qty) {
        invalidDetails.push({
          field: 'items',
          message: `Stok produk "${product.name}" tersisa ${product.stock}, tidak cukup untuk ${qty} item`,
        });
      }
    }

    if (invalidDetails.length > 0) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Satu atau lebih produk tidak ditemukan atau tidak tersedia',
        invalidDetails,
      );
    }

    const orderItemsPayload = productIds.map((productId) => {
      const product = productMap.get(productId);
      const qty = qtyByProductId.get(productId);
      return {
        product_id: product.id,
        product_name_snapshot: product.name,
        qty,
        unit_price: product.price,
        line_total: product.price * qty,
      };
    });

    const subtotal = orderItemsPayload.reduce((sum, item) => sum + item.line_total, 0);
    const shippingFee = 0;
    const total = subtotal + shippingFee;

    const deductedStocks = await deductProductStocks(productIds, qtyByProductId, productMap);

    let order = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const referenceCode = generateReferenceCode();
      const { data: insertedOrder, error: insertError } = await supabase
        .from('orders')
        .insert({
          reference_code: referenceCode,
          customer_name,
          customer_phone,
          address,
          notes: notes || null,
          subtotal,
          shipping_fee: shippingFee,
          total,
          payment_proof_url,
          status: 'MENUNGGU_KONFIRMASI',
        })
        .select('id, reference_code, status, subtotal, shipping_fee, total, created_at')
        .single();

      if (!insertError) {
        order = insertedOrder;
        break;
      }

      if (insertError.code === '23505' && attempt < 2) {
        continue;
      }

      await restoreProductStocks(deductedStocks);
      console.error('[Supabase] createOrder.insertOrder:', insertError);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal membuat pesanan');
    }

    const { error: itemsError } = await supabase
      .from('order_items')
      .insert(orderItemsPayload.map((item) => ({ ...item, order_id: order.id })));

    if (itemsError) {
      console.error('[Supabase] createOrder.insertItems:', itemsError);
      await supabase.from('orders').delete().eq('id', order.id);
      await restoreProductStocks(deductedStocks);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal menyimpan item pesanan');
    }

    const { error: historyError } = await supabase.from('order_status_history').insert({
      order_id: order.id,
      status: 'MENUNGGU_KONFIRMASI',
      note: 'Pesanan diterima',
      changed_by: 'system',
    });

    if (historyError) {
      console.error('[Supabase] createOrder.insertHistory:', historyError);
      await supabase.from('orders').delete().eq('id', order.id);
      await restoreProductStocks(deductedStocks);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal mencatat riwayat status pesanan');
    }

    await dispatchOrderPushNotification({ ...order, customer_name }, orderItemsPayload);

    return res.status(201).json({
      success: true,
      data: {
        reference_code: order.reference_code,
        status: order.status,
        subtotal: order.subtotal,
        shipping_fee: order.shipping_fee,
        total: order.total,
        created_at: order.created_at,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Track an order by reference code, returning only customer-safe fields.
 */
export async function trackOrder(req, res, next) {
  try {
    const referenceCode = String(req.params.referenceCode || '').trim().toUpperCase();
    if (!referenceCode) {
      throw new AppError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan');
    }

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id, reference_code, status, total, created_at, updated_at')
      .eq('reference_code', referenceCode)
      .maybeSingle();

    if (orderError) {
      console.error('[Supabase] trackOrder.order:', orderError);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memuat data pesanan');
    }

    if (!order) {
      throw new AppError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan');
    }

    const [
      { data: orderItems, error: itemsError },
      { data: statusHistory, error: historyError },
    ] = await Promise.all([
      supabase
        .from('order_items')
        .select('product_name_snapshot, qty, unit_price, line_total')
        .eq('order_id', order.id),
      supabase
        .from('order_status_history')
        .select('status, note, created_at')
        .eq('order_id', order.id)
        .order('created_at', { ascending: true }),
    ]);

    if (itemsError) {
      console.error('[Supabase] trackOrder.items:', itemsError);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memuat item pesanan');
    }

    if (historyError) {
      console.error('[Supabase] trackOrder.history:', historyError);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memuat riwayat status pesanan');
    }

    return res.json({
      success: true,
      data: {
        reference_code: order.reference_code,
        status: order.status,
        total: order.total,
        items: (orderItems || []).map((item) => ({
          product_name: item.product_name_snapshot,
          qty: item.qty,
          unit_price: item.unit_price,
          line_total: item.line_total,
        })),
        history: (statusHistory || []).map((entry) => ({
          status: entry.status,
          note: entry.note,
          created_at: entry.created_at,
        })),
        created_at: order.created_at,
        updated_at: order.updated_at,
      },
    });
  } catch (err) {
    return next(err);
  }
}

