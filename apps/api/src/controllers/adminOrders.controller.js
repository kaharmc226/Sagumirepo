import { env } from '../config/env.js';
import { supabase } from '../config/supabase.js';
import { AppError } from '../utils/AppError.js';
import { restoreProductStocks } from '../utils/stock.js';
import {
  ALLOWED_STATUS_TRANSITIONS,
  ORDER_STATUSES,
} from '../validators/adminOrders.validator.js';

const SIGNED_URL_EXPIRES_IN_SECONDS = 3600;

function mapOrderItem(item) {
  return {
    ...(item.id ? { id: item.id } : {}),
    product_id: item.product_id,
    product_name: item.product_name_snapshot,
    qty: item.qty,
    unit_price: item.unit_price,
    line_total: item.line_total,
  };
}

/**
 * List orders in FIFO order (created_at ASC) with optional status filter and pagination.
 */
export async function listAdminOrders(req, res, next) {
  try {
    const { status, page, limit } = req.query;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = supabase
      .from('orders')
      .select(
        'id, reference_code, customer_name, customer_phone, subtotal, shipping_fee, total, status, created_at, updated_at, order_items(product_id, product_name_snapshot, qty, unit_price, line_total)',
        { count: 'exact' },
      )
      .order('created_at', { ascending: true })
      .range(from, to);

    if (status) {
      query = query.eq('status', status);
    }

    const [listResult, ...statusCountResults] = await Promise.all([
      query,
      ...ORDER_STATUSES.map((st) =>
        supabase.from('orders').select('id', { count: 'exact', head: true }).eq('status', st),
      ),
    ]);

    const { data: rows, count, error } = listResult;
    const countError = statusCountResults.find((r) => r.error)?.error;

    if (error || countError) {
      console.error('[Supabase] listAdminOrders:', error || countError);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memuat daftar pesanan');
    }

    const statusCounts = { ALL: 0 };
    ORDER_STATUSES.forEach((st, idx) => {
      const statusCount = statusCountResults[idx].count ?? 0;
      statusCounts[st] = statusCount;
      statusCounts.ALL += statusCount;
    });

    const orders = (rows || []).map(({ order_items: rawItems, ...order }) => ({
      ...order,
      items: (rawItems || []).map(mapOrderItem),
    }));

    return res.json({
      success: true,
      data: orders,
      meta: {
        page,
        limit,
        total: count ?? 0,
        status_counts: statusCounts,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Fetch full order details for the Owner including a 1-hour Signed URL for payment proof.
 */
export async function getAdminOrderDetail(req, res, next) {
  try {
    const { id } = req.params;

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select(
        'id, reference_code, customer_name, customer_phone, address, notes, subtotal, shipping_fee, total, payment_proof_url, status, created_at, updated_at',
      )
      .eq('id', id)
      .maybeSingle();

    if (orderError) {
      console.error('[Supabase] getAdminOrderDetail.order:', orderError);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memuat detail pesanan');
    }

    if (!order) {
      throw new AppError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan');
    }

    const signedUrlPromise = order.payment_proof_url
      ? supabase.storage
          .from(env.supabaseStorageBucket)
          .createSignedUrl(order.payment_proof_url, SIGNED_URL_EXPIRES_IN_SECONDS)
      : Promise.resolve({ data: null, error: null });

    const [
      { data: orderItems, error: itemsError },
      { data: statusHistory, error: historyError },
      { data: signedUrlData, error: signedUrlError },
    ] = await Promise.all([
      supabase
        .from('order_items')
        .select('id, product_id, product_name_snapshot, qty, unit_price, line_total')
        .eq('order_id', order.id),
      supabase
        .from('order_status_history')
        .select('id, status, note, changed_by, created_at')
        .eq('order_id', order.id)
        .order('created_at', { ascending: true }),
      signedUrlPromise,
    ]);

    if (itemsError) {
      console.error('[Supabase] getAdminOrderDetail.items:', itemsError);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memuat item pesanan');
    }

    if (historyError) {
      console.error('[Supabase] getAdminOrderDetail.history:', historyError);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memuat riwayat status pesanan');
    }

    if (signedUrlError) {
      console.error('[Supabase] getAdminOrderDetail.signedUrl:', signedUrlError);
    }

    return res.json({
      success: true,
      data: {
        id: order.id,
        reference_code: order.reference_code,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone,
        address: order.address,
        notes: order.notes,
        subtotal: order.subtotal,
        shipping_fee: order.shipping_fee,
        total: order.total,
        status: order.status,
        payment_proof_url: order.payment_proof_url,
        payment_proof_signed_url: signedUrlError ? null : signedUrlData?.signedUrl || null,
        items: (orderItems || []).map(mapOrderItem),
        history: (statusHistory || []).map((entry) => ({
          id: entry.id,
          status: entry.status,
          note: entry.note,
          changed_by: entry.changed_by,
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

/**
 * Validate and apply an order status transition, appending an entry to order_status_history.
 */
export async function updateAdminOrderStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { status: nextStatus, note } = req.body;

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id, status')
      .eq('id', id)
      .maybeSingle();

    if (orderError) {
      console.error('[Supabase] updateAdminOrderStatus.fetch:', orderError);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memuat status pesanan');
    }

    if (!order) {
      throw new AppError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan');
    }

    const allowedNext = ALLOWED_STATUS_TRANSITIONS[order.status] || [];
    if (!allowedNext.includes(nextStatus)) {
      throw new AppError(
        400,
        'INVALID_STATUS_TRANSITION',
        `Perubahan status dari ${order.status} ke ${nextStatus} tidak diizinkan`,
      );
    }

    const { data: updatedOrder, error: updateError } = await supabase
      .from('orders')
      .update({ status: nextStatus })
      .eq('id', id)
      .eq('status', order.status)
      .select('id, status, updated_at')
      .maybeSingle();

    if (updateError) {
      console.error('[Supabase] updateAdminOrderStatus.update:', updateError);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memperbarui status pesanan');
    }

    if (!updatedOrder) {
      throw new AppError(
        400,
        'INVALID_STATUS_TRANSITION',
        'Status pesanan telah berubah, silakan muat ulang',
      );
    }

    const { error: historyError } = await supabase.from('order_status_history').insert({
      order_id: id,
      status: nextStatus,
      note: note || `Status diubah menjadi ${nextStatus.replaceAll('_', ' ')}`,
      changed_by: req.user?.email || 'owner',
    });

    if (historyError) {
      console.error('[Supabase] updateAdminOrderStatus.history:', historyError);
      await supabase.from('orders').update({ status: order.status }).eq('id', id);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal mencatat riwayat status pesanan');
    }

    if (nextStatus === 'DIBATALKAN') {
      const { data: orderItems, error: orderItemsError } = await supabase
        .from('order_items')
        .select('product_id, qty')
        .eq('order_id', id);

      if (orderItemsError) {
        console.error('[Supabase] updateAdminOrderStatus.restoreFetch:', orderItemsError);
      } else if (orderItems && orderItems.length > 0) {
        const itemsToRestore = orderItems
          .filter((item) => item.product_id && item.qty > 0)
          .map((item) => ({ productId: item.product_id, qty: item.qty }));
        await restoreProductStocks(itemsToRestore);
      }
    }

    return res.json({
      success: true,
      data: {
        id: updatedOrder.id,
        status: updatedOrder.status,
        updated_at: updatedOrder.updated_at,
      },
    });
  } catch (err) {
    return next(err);
  }
}

