import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const AI_UNAVAILABLE_MESSAGE =
  'Layanan AI sedang tidak tersedia, silakan coba beberapa saat lagi.';

const warmupState = {
  lastCheckedAt: 0,
  lastStatus: null,
  inFlightPromise: null,
};

/**
 * Reset cached AI warmup state (used by automated tests for isolation).
 */
export function resetWarmupState() {
  warmupState.lastCheckedAt = 0;
  warmupState.lastStatus = null;
  warmupState.inFlightPromise = null;
}

/**
 * Wake up the FastAPI AI service via public `GET /health` (0 Gemini tokens) with
 * cooldown caching and concurrent request deduplication. Never throws on cold start.
 */
export async function warmupAiService({ baseUrl, timeoutMs, cooldownMs, force = false } = {}) {
  const targetBase = (baseUrl || env.aiServiceUrl).replace(/\/+$/, '');
  const effectiveTimeout = timeoutMs ?? env.aiWarmupTimeoutMs;
  const effectiveCooldown = cooldownMs ?? env.aiWarmupCooldownMs;

  if (
    !force &&
    warmupState.lastStatus === 'ready' &&
    Date.now() - warmupState.lastCheckedAt < effectiveCooldown
  ) {
    return { ai_status: 'ready', cached: true };
  }

  if (!force && warmupState.inFlightPromise) {
    return await warmupState.inFlightPromise;
  }

  warmupState.inFlightPromise = (async () => {
    try {
      const response = await fetch(`${targetBase}/health`, {
        method: 'GET',
        signal: AbortSignal.timeout(effectiveTimeout),
      });

      if (response.ok) {
        const data = await response.json().catch(() => null);
        if (data?.status === 'ok') {
          warmupState.lastStatus = 'ready';
          warmupState.lastCheckedAt = Date.now();
          return { ai_status: 'ready', cached: false };
        }
      }
    } catch {
      // Render container may still be booting or network timed out; treat as warming
    } finally {
      warmupState.inFlightPromise = null;
    }

    warmupState.lastStatus = 'warming';
    warmupState.lastCheckedAt = Date.now();
    return { ai_status: 'warming', cached: false };
  })();

  return await warmupState.inFlightPromise;
}

/**
 * Send a JSON POST request to the internal FastAPI AI service with timeout handling.
 */
export async function postAiJson(pathname, payload, { baseUrl, timeoutMs } = {}) {
  const targetBase = (baseUrl || env.aiServiceUrl).replace(/\/+$/, '');
  const effectiveTimeout = timeoutMs ?? env.aiTimeoutMs;
  const url = `${targetBase}${pathname}`;

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (env.aiInternalApiKey) {
      headers['X-Internal-API-Key'] = env.aiInternalApiKey;
    }

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(effectiveTimeout),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      console.error(`[AI Service] ${pathname}: HTTP ${response.status} ${errorText}`);
      throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', AI_UNAVAILABLE_MESSAGE);
    }

    return await response.json();
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    console.error(`[AI Service] ${pathname}:`, err);
    throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', AI_UNAVAILABLE_MESSAGE);
  }
}

/**
 * Send a JSON GET request to the internal FastAPI AI service with timeout handling.
 */
export async function getAiJson(pathname, queryParams = {}, { baseUrl, timeoutMs } = {}) {
  const targetBase = (baseUrl || env.aiServiceUrl).replace(/\/+$/, '');
  const effectiveTimeout = timeoutMs ?? env.aiTimeoutMs;
  const search = new URLSearchParams();
  for (const [key, val] of Object.entries(queryParams || {})) {
    if (val !== undefined && val !== null && val !== '') {
      search.set(key, String(val));
    }
  }
  const qs = search.toString();
  const url = `${targetBase}${pathname}${qs ? `?${qs}` : ''}`;

  try {
    const headers = {};
    if (env.aiInternalApiKey) {
      headers['X-Internal-API-Key'] = env.aiInternalApiKey;
    }

    const response = await fetch(url, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(effectiveTimeout),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      console.error(`[AI Service] ${pathname}: HTTP ${response.status} ${errorText}`);
      throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', AI_UNAVAILABLE_MESSAGE);
    }

    return await response.json();
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    console.error(`[AI Service] ${pathname}:`, err);
    throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', AI_UNAVAILABLE_MESSAGE);
  }
}

/**
 * Classify customer message intent via FastAPI `POST /classify-intent`.
 */
export async function classifyIntent(text, options) {
  const data = await postAiJson('/classify-intent', { text }, options);
  if (!data || typeof data.intent !== 'string' || typeof data.confidence !== 'number') {
    console.error('[AI Service] /classify-intent: Invalid response shape', data);
    throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', AI_UNAVAILABLE_MESSAGE);
  }
  return {
    intent: data.intent,
    confidence: data.confidence,
  };
}

/**
 * Generate a RAG + Gemini reply via FastAPI `POST /chat`.
 */
export async function generateChatReply({ message, intent, history }, options) {
  const data = await postAiJson('/chat', { message, intent, history }, options);
  if (!data || typeof data.answer !== 'string' || !data.answer.trim()) {
    console.error('[AI Service] /chat: Invalid response shape', data);
    throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', AI_UNAVAILABLE_MESSAGE);
  }
  return {
    answer: data.answer,
    sources: Array.isArray(data.sources) ? data.sources : [],
  };
}

/**
 * Fetch stock demand forecast via FastAPI `GET /forecast/stock`.
 */
export async function fetchStockForecast({ days = 7, eventMode = 'normal', startDate } = {}, options) {
  const data = await getAiJson(
    '/forecast/stock',
    {
      days,
      event_mode: eventMode,
      start_date: startDate,
    },
    options,
  );
  if (!data || typeof data.horizon_days !== 'number' || !Array.isArray(data.items)) {
    console.error('[AI Service] /forecast/stock: Invalid response shape', data);
    throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', AI_UNAVAILABLE_MESSAGE);
  }
  return data;
}

