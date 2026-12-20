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

function resolveServiceTargets({ baseUrl, fallbackBaseUrl } = {}) {
  const primaryBase = (baseUrl || env.aiServiceUrl).replace(/\/+$/, '');
  const rawFallback =
    fallbackBaseUrl !== undefined
      ? fallbackBaseUrl
      : baseUrl
        ? ''
        : env.aiFallbackServiceUrl;
  const fallbackBase = (rawFallback || '').trim().replace(/\/+$/, '');
  const hasFallback = Boolean(fallbackBase) && fallbackBase !== primaryBase;
  return { primaryBase, fallbackBase: hasFallback ? fallbackBase : '' };
}

function isFastApiGeminiUnavailable(status, errorText) {
  if (status !== 503 || !errorText) return false;
  try {
    const parsed = JSON.parse(errorText);
    return parsed?.detail?.code === 'AI_SERVICE_UNAVAILABLE';
  } catch {
    return false;
  }
}

async function probeHealth(targetBase, timeoutMs) {
  try {
    const response = await fetch(`${targetBase}/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.ok) {
      const data = await response.json().catch(() => null);
      return data?.status === 'ok';
    }
  } catch {
    // Host may still be warming up or unreachable
  }
  return false;
}

/**
 * Wake up the FastAPI AI service via public `GET /health` (0 Gemini tokens) with
 * cooldown caching, concurrent request deduplication, and optional fallback probe.
 */
export async function warmupAiService({
  baseUrl,
  fallbackBaseUrl,
  timeoutMs,
  cooldownMs,
  force = false,
} = {}) {
  const { primaryBase, fallbackBase } = resolveServiceTargets({ baseUrl, fallbackBaseUrl });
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
      const primaryReady = await probeHealth(primaryBase, effectiveTimeout);
      if (primaryReady) {
        warmupState.lastStatus = 'ready';
        warmupState.lastCheckedAt = Date.now();
        return { ai_status: 'ready', cached: false };
      }

      if (fallbackBase) {
        const fallbackReady = await probeHealth(fallbackBase, effectiveTimeout);
        if (fallbackReady) {
          warmupState.lastStatus = 'ready';
          warmupState.lastCheckedAt = Date.now();
          return { ai_status: 'ready', cached: false };
        }
      }
    } finally {
      warmupState.inFlightPromise = null;
    }

    warmupState.lastStatus = 'warming';
    warmupState.lastCheckedAt = Date.now();
    return { ai_status: 'warming', cached: false };
  })();

  return await warmupState.inFlightPromise;
}

async function executeAiFetch(targetBase, { method, pathWithQuery, pathname, body, timeoutMs }) {
  const url = `${targetBase}${pathWithQuery}`;
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (env.aiInternalApiKey) {
    headers['X-Internal-API-Key'] = env.aiInternalApiKey;
  }

  try {
    const response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      console.error(`[AI Service] ${pathname}: HTTP ${response.status} ${errorText}`);
      const isClientErr = response.status >= 400 && response.status < 500;
      const isUpstreamGeminiDown = isFastApiGeminiUnavailable(response.status, errorText);
      const failoverEligible = !isClientErr && !isUpstreamGeminiDown;
      return { ok: false, failoverEligible };
    }

    return { ok: true, data: await response.json() };
  } catch (err) {
    console.error(`[AI Service] ${pathname}:`, err);
    return { ok: false, failoverEligible: true };
  }
}

async function requestAiJson(
  method,
  pathname,
  { queryParams, body, baseUrl, fallbackBaseUrl, timeoutMs, primaryTimeoutMs, fallbackTimeoutMs } = {},
) {
  let pathWithQuery = pathname;
  if (queryParams) {
    const search = new URLSearchParams();
    for (const [key, val] of Object.entries(queryParams)) {
      if (val !== undefined && val !== null && val !== '') {
        search.set(key, String(val));
      }
    }
    const qs = search.toString();
    if (qs) {
      pathWithQuery = `${pathname}?${qs}`;
    }
  }

  const { primaryBase, fallbackBase } = resolveServiceTargets({ baseUrl, fallbackBaseUrl });
  const effectivePrimaryTimeout = fallbackBase
    ? (primaryTimeoutMs ?? env.aiPrimaryTimeoutMs)
    : (timeoutMs ?? env.aiTimeoutMs);

  const primaryResult = await executeAiFetch(primaryBase, {
    method,
    pathWithQuery,
    pathname,
    body,
    timeoutMs: effectivePrimaryTimeout,
  });

  if (primaryResult.ok) {
    return primaryResult.data;
  }

  if (fallbackBase && primaryResult.failoverEligible) {
    console.warn(`[AI Service] Primary (${pathname}) unavailable; failing over to fallback.`);
    const effectiveFallbackTimeout = fallbackTimeoutMs ?? env.aiFallbackTimeoutMs;
    const fallbackResult = await executeAiFetch(fallbackBase, {
      method,
      pathWithQuery,
      pathname,
      body,
      timeoutMs: effectiveFallbackTimeout,
    });
    if (fallbackResult.ok) {
      return fallbackResult.data;
    }
  }

  throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', AI_UNAVAILABLE_MESSAGE);
}

/**
 * Send a JSON POST request to the internal FastAPI AI service with smart failover & timeout handling.
 */
export async function postAiJson(pathname, payload, options = {}) {
  return await requestAiJson('POST', pathname, { ...options, body: payload });
}

/**
 * Send a JSON GET request to the internal FastAPI AI service with smart failover & timeout handling.
 */
export async function getAiJson(pathname, queryParams = {}, options = {}) {
  return await requestAiJson('GET', pathname, { ...options, queryParams });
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
