export const RECENT_ORDERS_KEY = 'sagumi_recent_orders';
export const MAX_RECENT_ORDERS = 5;

function getDefaultStorage() {
  return typeof window !== 'undefined' ? window.localStorage : null;
}

export function normalizeOrderCode(code) {
  return String(code || '').trim().toUpperCase();
}

export function getRecentOrders(storage = getDefaultStorage()) {
  if (!storage) return [];
  try {
    const parsed = JSON.parse(storage.getItem(RECENT_ORDERS_KEY));
    if (!Array.isArray(parsed)) return [];

    const seen = new Set();
    const cleaned = [];
    for (const entry of parsed) {
      if (typeof entry !== 'string') continue;
      const normalized = normalizeOrderCode(entry);
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      cleaned.push(normalized);
      if (cleaned.length >= MAX_RECENT_ORDERS) break;
    }
    return cleaned;
  } catch {
    return [];
  }
}

export function saveRecentOrder(code, storage = getDefaultStorage()) {
  const normalized = normalizeOrderCode(code);
  const current = getRecentOrders(storage);
  if (!normalized) return current;

  const next = [normalized, ...current.filter((item) => item !== normalized)].slice(
    0,
    MAX_RECENT_ORDERS,
  );
  try {
    storage?.setItem(RECENT_ORDERS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota/privacy-mode errors
  }
  return next;
}

export function removeRecentOrder(code, storage = getDefaultStorage()) {
  const normalized = normalizeOrderCode(code);
  const next = getRecentOrders(storage).filter((item) => item !== normalized);
  try {
    if (next.length === 0) {
      storage?.removeItem(RECENT_ORDERS_KEY);
    } else {
      storage?.setItem(RECENT_ORDERS_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage quota/privacy-mode errors
  }
  return next;
}

export function clearRecentOrders(storage = getDefaultStorage()) {
  try {
    storage?.removeItem(RECENT_ORDERS_KEY);
  } catch {
    // Ignore storage quota/privacy-mode errors
  }
  return [];
}
