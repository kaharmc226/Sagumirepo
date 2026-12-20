import { env } from '../config/env.js';
import { supabase } from '../config/supabase.js';
import { isPushConfigured, sendTestPushToOwner } from '../services/pushService.js';
import { AppError } from '../utils/AppError.js';

/**
 * Return Web Push configuration status and public VAPID key (`GET /api/v1/admin/push/config`).
 */
export function getPushConfig(_req, res) {
  const configured = isPushConfigured(env);
  return res.json({
    success: true,
    data: {
      configured,
      public_key: configured ? env.vapidPublicKey : null,
    },
  });
}

/**
 * Save or refresh an Owner device push subscription (`POST /api/v1/admin/push/subscribe`).
 */
export async function subscribePush(req, res, next) {
  try {
    if (!isPushConfigured(env)) {
      throw new AppError(
        503,
        'PUSH_NOT_CONFIGURED',
        'Layanan notifikasi push belum dikonfigurasi di server',
      );
    }

    const { endpoint, keys, user_agent: userAgent } = req.body;

    const { error } = await supabase.from('owner_push_subscriptions').upsert(
      {
        owner_user_id: req.user.id,
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        user_agent: userAgent || null,
      },
      { onConflict: 'endpoint' },
    );

    if (error) {
      console.error('[Supabase] subscribePush:', error);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal menyimpan langganan notifikasi');
    }

    return res.status(201).json({
      success: true,
      data: {
        subscribed: true,
        endpoint,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Remove an Owner device push subscription (`DELETE /api/v1/admin/push/subscribe`).
 */
export async function unsubscribePush(req, res, next) {
  try {
    const { endpoint } = req.body;

    const { error } = await supabase
      .from('owner_push_subscriptions')
      .delete()
      .eq('endpoint', endpoint)
      .eq('owner_user_id', req.user.id);

    if (error) {
      console.error('[Supabase] unsubscribePush:', error);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal menghapus langganan notifikasi');
    }

    return res.json({
      success: true,
      data: {
        unsubscribed: true,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Send a test push notification to the authenticated Owner's devices (`POST /api/v1/admin/push/test`).
 */
export async function sendTestPush(req, res, next) {
  try {
    const result = await sendTestPushToOwner(req.user.id);
    return res.json({
      success: true,
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

