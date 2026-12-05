const KEY = 'sagumi_recent_orders';

export function getRecentOrders() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export function saveRecentOrder(code) {
  if (!code) return;
  const others = getRecentOrders().filter((item) => item !== code);
  try {
    localStorage.setItem(KEY, JSON.stringify([code, ...others].slice(0, 5)));
  } catch {
  }
}