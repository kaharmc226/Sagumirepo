import * as webPush from 'web-push';
import { env } from '../config/env.js';
import { supabase } from '../config/supabase.js';
import { AppError } from '../utils/AppError.js';

/**
 * Check whether VAPID keys and subject are properly configured for Web Push.
 */
export function isPushConfigured(config = env) {
  const pub = typeof config?.vapidPublicKey === 'string' ? config.vapidPublicKey.trim() : '';
  const priv = typeof config?.vapidPrivateKey === 'string' ? config.vapidPrivateKey.trim() : '';
  const subject = typeof config?.vapidSubject === 'string' ? config.vapidSubject.trim() : '';
  const validSubject = subject.startsWith('mailto:') || subject.startsWith('https://');
  return Boolean(pub && priv && validSubject);
}

/**
 * Format integer IDR as plain ASCII text (`Rp 45.000`) for push notification bodies.
 */
export function formatRupiahPlain(amount) {
  const num = Math.max(0, Math.round(Number(amount) || 0));
  return `Rp ${num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

/**
 * Build Web Push JSON payload for an incoming customer order.
 */
export function buildNewOrderPushPayload(order, items = []) {
  const totalQty = (items || []).reduce((sum, item) => sum + (Number(item?.qty) || 0), 0);
  const customerName = order?.customer_name || 'Pelanggan';
  const referenceCode = order?.reference_code || '';

  return {
    type: 'new_order',
    title: 'Pesanan Baru Masuk — Sagumi',
    body: `${customerName} · ${totalQty} item · ${formatRupiahPlain(order?.total)} (${referenceCode})`,
    url: '/admin?status=MENUNGGU_KONFIRMASI',
    reference_code: referenceCode,
    order_id: order?.id,
    tag: `sagumi-order-${referenceCode}`,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    timestamp: Date.now(),
  };
}

/**
 * Build Web Push JSON payload for Owner self-test notifications.
 */
export function buildTestPushPayload() {
  return {
    type: 'test',
    title: 'Tes Notifikasi Sagumi',
    body: 'Notifikasi pesanan baru sudah aktif di perangkat ini.',
    url: '/admin?status=MENUNGGU_KONFIRMASI',
    tag: 'sagumi-push-test',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    timestamp: Date.now(),
  };
}

/**
 * Send a push payload to a list of stored subscriptions and prune stale (404/410) endpoints.
 */
export async function sendPushToSubscriptions(subscriptions, payload, deps = {}) {
  const webPushClient = deps.webPushClient || webPush;
  const supabaseClient = deps.supabaseClient || supabase;
  const config = deps.config || env;

  if (!isPushConfigured(config) || !Array.isArray(subscriptions) || subscriptions.length === 0) {
    return { sent: 0, failed: 0, removed: 0 };
  }

  webPushClient.setVapidDetails(
    config.vapidSubject.trim(),
    config.vapidPublicKey.trim(),
    config.vapidPrivateKey.trim(),
  );

  const serializedPayload = JSON.stringify(payload);
  const results = await Promise.allSettled(
    subscriptions.map((sub) =>
      webPushClient.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        serializedPayload,
        { TTL: 3600, urgency: 'high' },
      ),
    ),
  );

  let sent = 0;
  let failed = 0;
  const staleEndpoints = [];

  results.forEach((result, idx) => {
    if (result.status === 'fulfilled') {
      sent += 1;
      return;
    }

    failed += 1;
    const err = result.reason;
    const statusCode = err?.statusCode;
    if (statusCode === 404 || statusCode === 410) {
      if (subscriptions[idx]?.endpoint) {
        staleEndpoints.push(subscriptions[idx].endpoint);
      }
    } else {
      console.error('[Push] sendNotification:', err?.message || err);
    }
  });

  let removed = 0;
  if (staleEndpoints.length > 0) {
    try {
      const { error: deleteError } = await supabaseClient
        .from('owner_push_subscriptions')
        .delete()
        .in('endpoint', staleEndpoints);

      if (deleteError) {
        console.error('[Push] pruneStaleSubscriptions:', deleteError);
      } else {
        removed = staleEndpoints.length;
      }
    } catch (pruneErr) {
      console.error('[Push] pruneStaleSubscriptions:', pruneErr);
    }
  }

  return { sent, failed, removed };
}

/**
 * Fire-and-forget Owner notification on new customer order. Never throws.
 */
export async function notifyOwnersOfNewOrder(order, items = [], deps = {}) {
  try {
    const supabaseClient = deps.supabaseClient || supabase;
    const config = deps.config || env;

    if (!isPushConfigured(config)) {
      return { sent: 0, failed: 0, removed: 0 };
    }

    const { data: subscriptions, error } = await supabaseClient
      .from('owner_push_subscriptions')
      .select('id, endpoint, p256dh, auth');

    if (error) {
      console.error('[Push] notifyOwnersOfNewOrder.select:', error);
      return { sent: 0, failed: 0, removed: 0 };
    }

    if (!subscriptions || subscriptions.length === 0) {
      return { sent: 0, failed: 0, removed: 0 };
    }

    const payload = buildNewOrderPushPayload(order, items);
    return await sendPushToSubscriptions(subscriptions, payload, deps);
  } catch (err) {
    console.error('[Push] notifyOwnersOfNewOrder:', err);
    return { sent: 0, failed: 0, removed: 0 };
  }
}

/**
 * Send a test notification to all subscribed devices belonging to the authenticated Owner.
 */
export async function sendTestPushToOwner(ownerUserId, deps = {}) {
  const supabaseClient = deps.supabaseClient || supabase;
  const config = deps.config || env;

  if (!isPushConfigured(config)) {
    throw new AppError(503, 'PUSH_NOT_CONFIGURED', 'Layanan notifikasi push belum dikonfigurasi di server');
  }

  const { data: subscriptions, error } = await supabaseClient
    .from('owner_push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('owner_user_id', ownerUserId);

  if (error) {
    console.error('[Push] sendTestPushToOwner.select:', error);
    throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memuat langganan notifikasi perangkat');
  }

  if (!subscriptions || subscriptions.length === 0) {
    throw new AppError(
      400,
      'NO_PUSH_SUBSCRIPTION',
      'Belum ada perangkat yang mengaktifkan notifikasi untuk akun ini',
    );
  }

  return sendPushToSubscriptions(subscriptions, buildTestPushPayload(), deps);
}
