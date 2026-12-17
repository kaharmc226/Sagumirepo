import { supabase } from '../config/supabase.js';
import { fetchStockForecast } from '../services/aiClient.js';
import { AppError } from '../utils/AppError.js';
import { resolveDateRange } from '../validators/adminAnalytics.validator.js';

const PAGE_CHUNK_SIZE = 1000;
const TOP_PRODUCTS_LIMIT = 5;

async function fetchNonCancelledOrders(startIso, endIso) {
  const orders = [];
  let from = 0;

  while (true) {
    const to = from + PAGE_CHUNK_SIZE - 1;
    const { data, error } = await supabase
      .from('orders')
      .select(
        'id, status, total, created_at, order_items(product_id, product_name_snapshot, qty, line_total)',
      )
      .neq('status', 'DIBATALKAN')
      .gte('created_at', startIso)
      .lte('created_at', endIso)
      .order('created_at', { ascending: true })
      .range(from, to);

    if (error) {
      console.error('[Supabase] fetchNonCancelledOrders:', error);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memuat data analitik pesanan');
    }

    const batch = data || [];
    orders.push(...batch);

    if (batch.length < PAGE_CHUNK_SIZE) {
      break;
    }
    from += PAGE_CHUNK_SIZE;
  }

  return orders;
}

function applyProductFilter(orders, productId) {
  const filtered = [];

  for (const order of orders) {
    const rawItems = order.order_items || [];
    if (!productId) {
      const qty = rawItems.reduce((sum, item) => sum + (item.qty || 0), 0);
      filtered.push({
        id: order.id,
        status: order.status,
        created_at: order.created_at,
        revenue: order.total || 0,
        qty,
        items: rawItems,
      });
      continue;
    }

    const matchingItems = rawItems.filter((item) => item.product_id === productId);
    if (matchingItems.length === 0) {
      continue;
    }

    const revenue = matchingItems.reduce((sum, item) => sum + (item.line_total || 0), 0);
    const qty = matchingItems.reduce((sum, item) => sum + (item.qty || 0), 0);
    filtered.push({
      id: order.id,
      status: order.status,
      created_at: order.created_at,
      revenue,
      qty,
      items: matchingItems,
    });
  }

  return filtered;
}

/**
 * Compute Owner analytics KPIs and top-selling products, excluding `DIBATALKAN` orders.
 */
export async function getAnalyticsSummary(req, res, next) {
  try {
    const { start_date, end_date, product_id } = req.query;
    const { startIso, endIso } = resolveDateRange({ start_date, end_date });
    const rawOrders = await fetchNonCancelledOrders(startIso, endIso);
    const orders = applyProductFilter(rawOrders, product_id);

    const totalOrders = orders.length;
    const totalRevenue = orders.reduce((sum, o) => sum + o.revenue, 0);
    const averageOrderValue = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;
    const pendingOrders = orders.filter((o) => o.status === 'MENUNGGU_KONFIRMASI').length;

    const productTotals = new Map();
    for (const order of orders) {
      for (const item of order.items) {
        const key = item.product_id || `snapshot:${item.product_name_snapshot}`;
        const existing = productTotals.get(key) || {
          product_id: item.product_id,
          name: item.product_name_snapshot,
          total_qty: 0,
          total_revenue: 0,
        };
        existing.total_qty += item.qty || 0;
        existing.total_revenue += item.line_total || 0;
        productTotals.set(key, existing);
      }
    }

    const topProducts = Array.from(productTotals.values())
      .sort((a, b) => b.total_revenue - a.total_revenue || b.total_qty - a.total_qty)
      .slice(0, TOP_PRODUCTS_LIMIT);

    return res.json({
      success: true,
      data: {
        total_orders: totalOrders,
        total_revenue: totalRevenue,
        average_order_value: averageOrderValue,
        pending_orders: pendingOrders,
        top_products: topProducts,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Compute daily sales trend time series with zero-filled days, excluding `DIBATALKAN` orders.
 */
export async function getSalesTrend(req, res, next) {
  try {
    const { start_date, end_date, product_id } = req.query;
    const { startIso, endIso, allDates } = resolveDateRange({ start_date, end_date });
    const rawOrders = await fetchNonCancelledOrders(startIso, endIso);
    const orders = applyProductFilter(rawOrders, product_id);

    const dailyBuckets = new Map(
      allDates.map((date) => [
        date,
        {
          date,
          total_orders: 0,
          total_revenue: 0,
          total_qty: 0,
        },
      ]),
    );

    for (const order of orders) {
      const dateKey = new Date(order.created_at).toISOString().slice(0, 10);
      const bucket = dailyBuckets.get(dateKey);
      if (!bucket) continue;
      bucket.total_orders += 1;
      bucket.total_revenue += order.revenue;
      bucket.total_qty += order.qty;
    }

    return res.json({
      success: true,
      data: {
        interval: 'daily',
        points: Array.from(dailyBuckets.values()),
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Forward stock demand forecast request to FastAPI AI service (`GET /forecast/stock`).
 */
export async function getStockForecast(req, res, next) {
  try {
    const { days = 7, event_mode = 'normal', start_date } = req.query;
    const forecast = await fetchStockForecast({
      days: Number(days),
      eventMode: event_mode,
      startDate: start_date,
    });

    return res.json({
      success: true,
      data: forecast,
    });
  } catch (err) {
    return next(err);
  }
}

