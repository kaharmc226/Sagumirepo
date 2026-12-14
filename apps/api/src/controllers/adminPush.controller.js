import {
  getPushPublicConfig,
  isPushConfigured,
  removeOwnerSubscription,
  saveOwnerSubscription,
  sendTestNotification,
} from '../services/pushService.js';
import { AppError } from '../utils/AppError.js';

/**
 * Return VAPID public key availability for the Owner dashboard (`GET /api/v1/admin/push/public-key`).
 */
export function getPushConfig(_req, res) {
  return res.json({
    success: true,
    data: getPushPublicConfig(),
  });
}

/**
 * Register or update the authenticated Owner's browser push subscription (`POST /api/v1/admin/push/subscribe`).
 */
export async function subscribePush(req, res, next) {
  try {
    if (!isPushConfigured()) {
      throw new AppError(
        503,
        'PUSH_NOT_CONFIGURED',
        'Web Push belum dikonfigurasi pada server (VAPID key belum diisi).',
      );
    }

    const saved = await saveOwnerSubscription({
      ownerUserId: req.user.id,
      subscription: req.body,
      userAgent: req.get('user-agent'),
    });

    return res.status(201).json({
      success: true,
      data: {
        subscribed: true,
        endpoint: saved.endpoint,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Remove a browser push subscription for the authenticated Owner (`DELETE /api/v1/admin/push/unsubscribe`).
 */
export async function unsubscribePush(req, res, next) {
  try {
    await removeOwnerSubscription({
      ownerUserId: req.user.id,
      endpoint: req.body.endpoint,
    });

    return res.json({
      success: true,
      data: {
        subscribed: false,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Send a test Web Push notification to the authenticated Owner's registered devices (`POST /api/v1/admin/push/test`).
 */
export async function sendTestPush(req, res, next) {
  try {
    if (!isPushConfigured()) {
      throw new AppError(
        503,
        'PUSH_NOT_CONFIGURED',
        'Web Push belum dikonfigurasi pada server (VAPID key belum diisi).',
      );
    }

    const stats = await sendTestNotification(req.user.id);
    return res.json({
      success: true,
      data: {
        sent: stats.sent,
        removed: stats.removed,
        total: stats.total,
      },
    });
  } catch (err) {
    return next(err);
  }
}

