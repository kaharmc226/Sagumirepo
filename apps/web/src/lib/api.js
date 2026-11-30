import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1',
  // 45s to accommodate Render free-tier cold starts in staging
  timeout: 45000,
});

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
