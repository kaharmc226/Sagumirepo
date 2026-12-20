import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

/**
 * Create a rate limiter returning standard API_CONTRACT `429 RATE_LIMITED` JSON payloads.
 */
export function createRateLimiter({ windowMs, max, message }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message,
        },
      });
    },
  });
}

export const chatRateLimiter = createRateLimiter({
  windowMs: env.chatRateLimitWindowMs,
  max: env.chatRateLimitMax,
  message: 'Terlalu banyak pesan ke asisten AI. Silakan tunggu sebentar sebelum mengirim ulang.',
});

export const authRateLimiter = createRateLimiter({
  windowMs: env.authRateLimitWindowMs,
  max: env.authRateLimitMax,
  message: 'Terlalu banyak percobaan login. Silakan coba lagi beberapa saat lagi.',
});

export const orderRateLimiter = createRateLimiter({
  windowMs: env.orderRateLimitWindowMs,
  max: env.orderRateLimitMax,
  message: 'Terlalu banyak permintaan pembuatan pesanan. Silakan tunggu sebentar.',
});

export const uploadRateLimiter = createRateLimiter({
  windowMs: env.uploadRateLimitWindowMs,
  max: env.uploadRateLimitMax,
  message: 'Terlalu banyak unggahan bukti pembayaran. Silakan tunggu sebentar sebelum mencoba lagi.',
});

export const trackOrderRateLimiter = createRateLimiter({
  windowMs: env.trackRateLimitWindowMs,
  max: env.trackRateLimitMax,
  message: 'Terlalu banyak permintaan pelacakan pesanan. Silakan tunggu sebentar.',
});

