/**
 * Normalize an API base URL by trimming whitespace and stripping trailing slashes.
 */
export function normalizeApiBaseUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

/**
 * Resolve primary (e.g. Vercel Serverless) and optional backup (e.g. Render) API base URLs.
 */
export function resolveApiTargets({ primaryBaseUrl, fallbackBaseUrl } = {}) {
  const primary = normalizeApiBaseUrl(primaryBaseUrl) || 'http://localhost:4000/api/v1';
  const rawFallback = normalizeApiBaseUrl(fallbackBaseUrl);
  const fallback = rawFallback && rawFallback !== primary ? rawFallback : '';
  return {
    primaryBaseUrl: primary,
    fallbackBaseUrl: fallback,
  };
}

/**
 * Identify endpoints backed by slow AI/forecast calls that should keep their longer timeout on primary.
 */
export function isAiBackedEndpoint(url) {
  const path = String(url || '').split('?')[0].replace(/\/+$/, '');
  return path === '/chat' || path.endsWith('/chat') || path.includes('/admin/analytics/stock-forecast');
}

/**
 * Identify non-idempotent POST endpoints where retrying after an ambiguous timeout could duplicate records.
 */
export function isNonIdempotentWrite(method, url) {
  if (String(method || 'GET').toUpperCase() !== 'POST') {
    return false;
  }
  const path = String(url || '').split('?')[0].replace(/\/+$/, '');
  return path === '/orders' || path === '/admin/products';
}

/**
 * Detect structured Sagumi API errors (`{ error: { code } }`) produced by Express itself.
 */
export function hasStructuredApiError(err) {
  return Boolean(err?.response?.data?.error?.code);
}

/**
 * Determine whether a failed primary API call should fail over to the backup Render host.
 * Only hosting/network/timeout/unstructured 5xx errors fail over; 4xx and Express-handled 5xx do not.
 */
export function isApiFailoverEligible(err, { method, url } = {}) {
  if (err?.config?._usedFallback || err?.code === 'ERR_CANCELED') {
    return false;
  }

  const status = err?.response?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return false;
  }

  if (typeof status === 'number' && status >= 500 && hasStructuredApiError(err)) {
    return false;
  }

  const isTimeout = err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT' || status === 504;
  if (isNonIdempotentWrite(method, url) && isTimeout) {
    return false;
  }

  if (!err?.response) {
    return true;
  }

  return typeof status === 'number' && status >= 500;
}

/**
 * Create a stateful failover controller routing primary traffic to Vercel with automatic Render backup.
 */
export function createApiFailoverController({
  primaryBaseUrl,
  fallbackBaseUrl,
  primaryTimeoutMs = 12000,
  fallbackTimeoutMs = 45000,
  stickyWindowMs = 120_000,
  now = () => Date.now(),
} = {}) {
  const targets = resolveApiTargets({ primaryBaseUrl, fallbackBaseUrl });
  const hasFallback = Boolean(targets.fallbackBaseUrl);
  let fallbackActiveUntil = 0;

  return {
    primaryBaseUrl: targets.primaryBaseUrl,
    fallbackBaseUrl: targets.fallbackBaseUrl,
    hasFallback,

    prepareRequestConfig(config = {}) {
      if (!hasFallback || config._usedFallback) {
        return config;
      }

      if (config._originalTimeout === undefined) {
        config._originalTimeout = config.timeout;
      }

      if (now() < fallbackActiveUntil) {
        config.baseURL = targets.fallbackBaseUrl;
        config._usedFallback = true;
        config.timeout = Math.max(config._originalTimeout || 0, fallbackTimeoutMs);
        return config;
      }

      config.baseURL = targets.primaryBaseUrl;
      if (!isAiBackedEndpoint(config.url)) {
        config.timeout = Math.min(config._originalTimeout || primaryTimeoutMs, primaryTimeoutMs);
      }
      return config;
    },

    buildFallbackRetryConfig(err) {
      if (!hasFallback || !err?.config || err.config._usedFallback) {
        return null;
      }

      if (!isApiFailoverEligible(err, { method: err.config.method, url: err.config.url })) {
        return null;
      }

      const requestedTimeout = err.config._originalTimeout || err.config.timeout || 0;
      return {
        ...err.config,
        baseURL: targets.fallbackBaseUrl,
        timeout: Math.max(requestedTimeout, fallbackTimeoutMs),
        _usedFallback: true,
      };
    },

    markFallbackSucceeded() {
      if (hasFallback) {
        fallbackActiveUntil = now() + stickyWindowMs;
      }
    },

    reset() {
      fallbackActiveUntil = 0;
    },
  };
}
