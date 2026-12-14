import { sendNotification, setVapidDetails } from 'web-push';
import { env } from '../config/env.js';
import { supabase } from '../config/supabase.js';

let customStore = null;
let customSender = null;

function formatRupiah(amount) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount ?? 0);
}

/**
 * Override persistence/transport adapters for isolated unit tests.
 */
export function setPushTestAdapters({ store = null, sender = null } = {}) {
  customStore = store;
  customSender = sender;
}

/**
 * Restore default Supabase store and web-push transport adapters.
 */
export function resetPushTestAdapters() {
  customStore = null;
  customSender = null;
}

/**
 * Return true when both VAPID keys are configured.
 */
export function isPushConfigured() {
  return Boolean(env.vapidPublicKey && env.vapidPrivateKey);
}

/**
 * Return public Web Push configuration for the Owner dashboard.
 */
export function getPushPublicConfig() {
  return {
    enabled: isPushConfigured(),
    public_key: isPushConfigured() ? env.vapidPublicKey : null,
  };
}

const defaultStore = {
  async upsertSubscription({ ownerUserId, endpoint, p256dh, auth, userAgent }) {
    const { data, error } = await supabase
      .from('owner_push_subscriptions')
      .upsert(
        {
          owner_user_id: ownerUserId,
          endpoint,
          p256dh,
          auth,
          user_agent: userAgent || null,
        },
        { onConflict: 'endpoint' },
      )
      .select('id, endpoint, updated_at')
      .single();

    if (error) {
      throw new Error(`Gagal menyimpan langganan notifikasi: ${error.message}`);
    }
    return data;
  },

  async deleteSubscription({ ownerUserId, endpoint }) {
    let query = supabase.from('owner_push_subscriptions').delete().eq('endpoint', endpoint);
    if (ownerUserId) {
      query = query.eq('owner_user_id', ownerUserId);
    }
    const { error } = await query;
    if (error) {
      throw new Error(`Gagal menghapus langganan notifikasi: ${error.message}`);
    }
  },

  async listSubscriptions(ownerUserId = null) {
    let query = supabase
      .from('owner_push_subscriptions')
      .select('id, owner_user_id, endpoint, p256dh, auth');
    if (ownerUserId) {
      query = query.eq('owner_user_id', ownerUserId);
    }
    const { data, error } = await query;
    if (error) {
      throw new Error(`Gagal memuat daftar langganan notifikasi: ${error.message}`);
    }
    return data || [];
  },
};

function getStore() {
  return customStore || defaultStore;
}

async function defaultSendNotification(subscription, payloadString) {
  setVapidDetails(env.vapidSubject, env.vapidPublicKey, env.vapidPrivateKey);
  return sendNotification(subscription, payloadString);
}

function getSender() {
  return customSender || defaultSendNotification;
}

/**
 * Save or update an Owner browser push subscription.
 */
export async function saveOwnerSubscription({ ownerUserId, subscription, userAgent }) {
  return getStore().upsertSubscription({
    ownerUserId,
    endpoint: subscription.endpoint,
    p256dh: subscription.keys.p256dh,
    auth: subscription.keys.auth,
    userAgent: userAgent ? String(userAgent).slice(0, 300) : null,
  });
}

/**
 * Remove an Owner browser push subscription by endpoint.
 */
export async function removeOwnerSubscription({ ownerUserId, endpoint }) {
  return getStore().deleteSubscription({ ownerUserId, endpoint });
}

/**
 * Deliver a push payload to subscriptions, automatically removing expired (404/410) endpoints.
 */
async function deliverToSubscriptions(subscriptions, payload) {
  const payloadString = JSON.stringify(payload);
  const sender = getSender();
  const store = getStore();
  let sent = 0;
  let removed = 0;

  await Promise.all(
    subscriptions.map(async (row) => {
      const pushSubscription = {
        endpoint: row.endpoint,
        keys: {
          p256dh: row.p256dh,
          auth: row.auth,
        },
      };

      try {
        await sender(pushSubscription, payloadString);
        sent += 1;
      } catch (err) {
        const statusCode = err?.statusCode ?? err?.status;
        if (statusCode === 404 || statusCode === 410) {
          removed += 1;
          await store.deleteSubscription({ endpoint: row.endpoint }).catch((delErr) => {
            console.error('[WebPush] Failed to remove expired subscription:', delErr);
          });
        } else {
          console.error('[WebPush] Notification delivery failed:', err?.message || err);
        }
      }
    }),
  );

  return { sent, removed, total: subscriptions.length };
}

/**
 * Send a test push notification to all registered devices of the authenticated Owner.
 */
export async function sendTestNotification(ownerUserId) {
  if (!isPushConfigured()) {
    return { configured: false, sent: 0, removed: 0, total: 0 };
  }

  const subscriptions = await getStore().listSubscriptions(ownerUserId);
  if (subscriptions.length === 0) {
    return { configured: true, sent: 0, removed: 0, total: 0 };
  }

  const stats = await deliverToSubscriptions(subscriptions, {
    title: 'Tes Notifikasi Sagumi',
    body: 'Notifikasi pesanan baru aktif di perangkat ini.',
    url: '/admin',
    tag: 'sagumi-push-test',
  });

  return { configured: true, ...stats };
}

/**
 * Fire-and-forget notification to all subscribed Owner devices when a new order is placed.
 * Never throws so customer checkout stays resilient.
 */
export async function notifyNewOrder({
  referenceCode,
  customerName,
  total,
  items = [],
  lowStockProducts = [],
}) {
  if (!isPushConfigured()) {
    return { skipped: true, reason: 'not_configured', sent: 0, removed: 0, total: 0 };
  }

  try {
    const subscriptions = await getStore().listSubscriptions(null);
    if (subscriptions.length === 0) {
      return { skipped: false, sent: 0, removed: 0, total: 0 };
    }

    const firstItem = items[0];
    const firstName = firstItem?.product_name_snapshot || firstItem?.product_name || 'Produk';
    const itemSummary =
      items.length === 0
        ? 'Pesanan baru'
        : items.length === 1
          ? `${firstItem.qty}x ${firstName}`
          : `${firstItem.qty}x ${firstName} (+${items.length - 1} lainnya)`;

    let body = `${customerName} — ${itemSummary} · ${formatRupiah(total)}`;
    if (Array.isArray(lowStockProducts) && lowStockProducts.length > 0) {
      const lowSummary = lowStockProducts
        .slice(0, 2)
        .map((p) => `${p.name} (${p.remaining})`)
        .join(', ');
      body += ` · Stok menipis: ${lowSummary}`;
    }

    const stats = await deliverToSubscriptions(subscriptions, {
      title: `Pesanan Baru · ${referenceCode}`,
      body,
      url: '/admin?status=MENUNGGU_KONFIRMASI',
      tag: `order-${referenceCode}`,
    });

    return { skipped: false, ...stats };
  } catch (err) {
    console.error('[WebPush] notifyNewOrder error:', err);
    return { skipped: false, error: true, sent: 0, removed: 0, total: 0 };
  }
}
