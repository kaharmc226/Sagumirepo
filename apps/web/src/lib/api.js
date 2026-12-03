import axios from 'axios';
import { getOwnerToken, notifyOwnerUnauthorized } from './auth';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1',
  // 45s to accommodate Render free-tier cold starts in staging
  timeout: 45000,
});

api.interceptors.request.use((config) => {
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
  (response) => response,
  (err) => {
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
