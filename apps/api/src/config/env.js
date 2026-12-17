import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root .env (Sagumirepo/.env) first, then local apps/api/.env if present
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();

const requiredVars = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'JWT_SECRET'];
for (const key of requiredVars) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}

export const env = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  supabaseStorageBucket: process.env.SUPABASE_STORAGE_BUCKET || 'payment-proofs',
  supabaseProductImagesBucket: process.env.SUPABASE_PRODUCT_IMAGES_BUCKET || 'product-images',
  aiServiceUrl: (process.env.AI_SERVICE_URL || 'http://localhost:8000').replace(/\/+$/, ''),
  aiFallbackServiceUrl: (process.env.AI_FALLBACK_SERVICE_URL || '').trim().replace(/\/+$/, ''),
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS) || 45000,
  aiPrimaryTimeoutMs: Number(process.env.AI_PRIMARY_TIMEOUT_MS) || 12000,
  aiFallbackTimeoutMs: Number(process.env.AI_FALLBACK_TIMEOUT_MS) || 32000,
  aiWarmupTimeoutMs: Number(process.env.AI_WARMUP_TIMEOUT_MS) || 8000,
  aiWarmupCooldownMs: Number(process.env.AI_WARMUP_COOLDOWN_MS) || 60_000,
  aiInternalApiKey: (process.env.AI_INTERNAL_API_KEY || '').trim(),
  intentConfidenceThreshold: Number(process.env.INTENT_CONFIDENCE_THRESHOLD) || 0.6,
  chatRateLimitWindowMs: Number(process.env.CHAT_RATE_LIMIT_WINDOW_MS) || 60_000,
  chatRateLimitMax: Number(process.env.CHAT_RATE_LIMIT_MAX) || 20,
  authRateLimitWindowMs: Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS) || 900_000,
  authRateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX) || 15,
  orderRateLimitWindowMs: Number(process.env.ORDER_RATE_LIMIT_WINDOW_MS) || 60_000,
  orderRateLimitMax: Number(process.env.ORDER_RATE_LIMIT_MAX) || 10,
  uploadRateLimitWindowMs: Number(process.env.UPLOAD_RATE_LIMIT_WINDOW_MS) || 60_000,
  uploadRateLimitMax: Number(process.env.UPLOAD_RATE_LIMIT_MAX) || 10,
  trackRateLimitWindowMs: Number(process.env.TRACK_RATE_LIMIT_WINDOW_MS) || 60_000,
  trackRateLimitMax: Number(process.env.TRACK_RATE_LIMIT_MAX) || 30,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  vapidPublicKey: (process.env.VAPID_PUBLIC_KEY || '').trim(),
  vapidPrivateKey: (process.env.VAPID_PRIVATE_KEY || '').trim(),
  vapidSubject: (process.env.VAPID_SUBJECT || 'mailto:owner@sagumi.id').trim(),
};
