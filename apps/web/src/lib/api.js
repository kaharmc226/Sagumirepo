import axios from 'axios';
import { getOwnerToken, notifyOwnerUnauthorized } from './auth';
import { createApiFailoverController } from './apiFailover';

const primaryTimeoutMs = Number(import.meta.env.VITE_API_PRIMARY_TIMEOUT_MS) || 12000;
const fallbackTimeoutMs = Number(import.meta.env.VITE_API_FALLBACK_TIMEOUT_MS) || 45000;

export const apiFailover = createApiFailoverController({
  primaryBaseUrl: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1',
  fallbackBaseUrl: import.meta.env.VITE_API_FALLBACK_BASE_URL || '',
  primaryTimeoutMs,
  fallbackTimeoutMs,
});

export const api = axios.create({
  baseURL: apiFailover.primaryBaseUrl,
  // 45s accommodates fallback Render cold starts and longer AI/forecast requests
  timeout: fallbackTimeoutMs,
});

api.interceptors.request.use((config) => {
  apiFailover.prepareRequestConfig(config);

  const token = getOwnerToken();
  const hasAuthHeader =
    Boolean(config.headers?.Authorization) || Boolean(config.headers?.get?.('Authorization'));
  if (token && !hasAuthHeader) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    if (response?.config?._usedFallback) {
      apiFailover.markFallbackSucceeded();
    }
    return response;
  },
  (err) => {
    const retryConfig = apiFailover.buildFallbackRetryConfig(err);
    if (retryConfig) {
      console.warn(`[API Failover] Primary unavailable for ${retryConfig.url}; retrying backup host.`);
      return api.request(retryConfig);
    }

    if (err?.response?.status === 401) {
      const reqUrl = String(err?.config?.url || '');
      if (!reqUrl.includes('/auth/login')) {
        notifyOwnerUnauthorized();
      }
    }
    return Promise.reject(err);
  },
);

export function formatRupiah(amount) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount ?? 0);
}

export function formatDateTime(isoString) {
  if (!isoString) return '-';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Normalize Axios/API errors into `{ code, message, fieldErrors }`.
 */
export function parseApiError(err) {
  const apiError = err?.response?.data?.error;
  const fieldErrors = {};

  if (Array.isArray(apiError?.details)) {
    for (const detail of apiError.details) {
      if (detail?.field && detail?.message && !fieldErrors[detail.field]) {
        fieldErrors[detail.field] = detail.message;
      }
    }
  }

  if (apiError) {
    return {
      code: apiError.code || 'INTERNAL_ERROR',
      message: apiError.message || 'Terjadi kesalahan pada server.',
      fieldErrors,
    };
  }

  if (err?.response?.status === 413) {
    return {
      code: 'FILE_TOO_LARGE',
      message: 'Ukuran file maksimal 4 MB.',
      fieldErrors,
    };
  }

  if (err?.code === 'ECONNABORTED') {
    return {
      code: 'TIMEOUT',
      message: 'Permintaan memakan waktu terlalu lama. Coba kirim ulang sebentar lagi.',
      fieldErrors,
    };
  }

  return {
    code: 'NETWORK_ERROR',
    message: 'Gagal terhubung ke server. Periksa koneksi internet Anda.',
    fieldErrors,
  };
}

/**
 * Submit a new customer order to Express (`POST /api/v1/orders`).
 */
export async function createOrder(payload) {
  const { data } = await api.post('/orders', payload);
  return data.data;
}

/**
 * Upload payment proof image to Express (`POST /api/v1/uploads/payment-proof`).
 * Returns `{ file_path }`.
 */
export async function uploadPaymentProof(file) {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await api.post('/uploads/payment-proof', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data.data;
}

/**
 * Track an order by reference code (`GET /api/v1/orders/track/:referenceCode`).
 */
export async function trackOrder(referenceCode) {
  const normalized = String(referenceCode || '').trim().toUpperCase();
  const { data } = await api.get(`/orders/track/${encodeURIComponent(normalized)}`);
  return data.data;
}

/**
 * Authenticate Owner account (`POST /api/v1/auth/login`).
 * Returns `{ token, user }`.
 */
export async function loginOwner({ email, password }) {
  const { data } = await api.post('/auth/login', { email, password });
  return data.data;
}

/**
 * Verify and fetch the currently authenticated Owner (`GET /api/v1/auth/me`).
 */
export async function fetchOwnerMe() {
  const { data } = await api.get('/auth/me');
  return data.data.user;
}

/**
 * Fetch paginated FIFO orders queue for Owner (`GET /api/v1/admin/orders`).
 * Returns `{ orders, meta }`.
 */
export async function fetchAdminOrders({ status, page = 1, limit = 20 } = {}) {
  const params = { page, limit };
  if (status && status !== 'ALL') {
    params.status = status;
  }
  const { data } = await api.get('/admin/orders', { params });
  return {
    orders: data.data || [],
    meta: data.meta || { page, limit, total: 0 },
  };
}

/**
 * Fetch full order detail with Signed URL for payment proof (`GET /api/v1/admin/orders/:id`).
 */
export async function fetchAdminOrderDetail(orderId) {
  const { data } = await api.get(`/admin/orders/${encodeURIComponent(orderId)}`);
  return data.data;
}

/**
 * Update an order status (`PATCH /api/v1/admin/orders/:id/status`).
 */
export async function updateAdminOrderStatus(orderId, { status, note } = {}) {
  const payload = { status };
  if (typeof note === 'string' && note.trim()) {
    payload.note = note.trim();
  }
  const { data } = await api.patch(`/admin/orders/${encodeURIComponent(orderId)}/status`, payload);
  return data.data;
}

/**
 * Fetch catalog products (`GET /api/v1/products`).
 */
export async function fetchProductsList() {
  const { data } = await api.get('/products');
  return data.data || [];
}

function buildAnalyticsParams({ startDate, endDate, productId } = {}) {
  const params = {};
  if (startDate) params.start_date = startDate;
  if (endDate) params.end_date = endDate;
  if (productId && productId !== 'all') params.product_id = productId;
  return params;
}

/**
 * Fetch Owner analytics KPI summary (`GET /api/v1/admin/analytics/summary`).
 */
export async function fetchAdminAnalyticsSummary(filters = {}) {
  const { data } = await api.get('/admin/analytics/summary', {
    params: buildAnalyticsParams(filters),
  });
  return data.data;
}

/**
 * Fetch Owner daily sales trend (`GET /api/v1/admin/analytics/sales-trend`).
 */
export async function fetchAdminSalesTrend(filters = {}) {
  const { data } = await api.get('/admin/analytics/sales-trend', {
    params: buildAnalyticsParams(filters),
  });
  return data.data;
}

/**
 * Fetch Owner stock demand forecast (`GET /api/v1/admin/analytics/stock-forecast`).
 */
export async function fetchAdminStockForecast({ days = 7, eventMode = 'normal', startDate } = {}) {
  const params = { days, event_mode: eventMode };
  if (startDate) params.start_date = startDate;
  const { data } = await api.get('/admin/analytics/stock-forecast', {
    params,
    timeout: 45000,
  });
  return data.data;
}

/**
 * Fetch all products for Owner management (`GET /api/v1/admin/products`).
 */
export async function fetchAdminProducts() {
  const { data } = await api.get('/admin/products');
  return data.data || [];
}

/**
 * Create a new product (`POST /api/v1/admin/products`).
 */
export async function createAdminProduct(payload) {
  const { data } = await api.post('/admin/products', payload);
  return data.data;
}

/**
 * Update product fields or stock (`PATCH /api/v1/admin/products/:id`).
 */
export async function updateAdminProduct(productId, payload) {
  const { data } = await api.patch(`/admin/products/${encodeURIComponent(productId)}`, payload);
  return data.data;
}

/**
 * Delete unused product or soft-deactivate ordered product (`DELETE /api/v1/admin/products/:id`).
 */
export async function deleteAdminProduct(productId) {
  const { data } = await api.delete(`/admin/products/${encodeURIComponent(productId)}`);
  return data.data;
}

/**
 * Upload & auto-normalize (800x800 WebP) a product photo (`POST /api/v1/admin/products/upload-image`).
 */
export async function uploadAdminProductImage(file) {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await api.post('/admin/products/upload-image', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data.data;
}

/**
 * Wake up the Express + FastAPI AI service before a customer starts chatting (`GET /api/v1/chat/warmup`).
 * Returns `{ ai_status: 'ready' | 'warming' }`.
 */
export async function warmupChat() {
  const { data } = await api.get('/chat/warmup', { timeout: 12000 });
  return data.data;
}

/**
 * Send a customer chat message to Express (`POST /api/v1/chat`).
 * Returns `{ answer, intent, sources }`.
 */
export async function sendChatMessage({ sessionId, message }) {
  const { data } = await api.post(
    '/chat',
    {
      session_id: sessionId,
      message,
    },
    { timeout: 55000 },
  );
  return data.data;
}

/**
 * Fetch Web Push configuration status & public VAPID key (`GET /api/v1/admin/push/config`).
 */
export async function fetchAdminPushConfig() {
  const { data } = await api.get('/admin/push/config');
  return data.data;
}

/**
 * Save or update an Owner device push subscription (`POST /api/v1/admin/push/subscribe`).
 */
export async function subscribeAdminPush(payload) {
  const { data } = await api.post('/admin/push/subscribe', payload);
  return data.data;
}

/**
 * Remove an Owner device push subscription (`DELETE /api/v1/admin/push/subscribe`).
 */
export async function unsubscribeAdminPush(endpoint) {
  const { data } = await api.delete('/admin/push/subscribe', {
    data: { endpoint },
  });
  return data.data;
}

/**
 * Send a test Web Push notification to the signed-in Owner (`POST /api/v1/admin/push/test`).
 */
export async function sendAdminTestPush() {
  const { data } = await api.post('/admin/push/test');
  return data.data;
}
