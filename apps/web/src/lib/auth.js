export const OWNER_TOKEN_KEY = 'sagumi_owner_token';
export const OWNER_USER_KEY = 'sagumi_owner_user';
export const OWNER_UNAUTHORIZED_EVENT = 'sagumi:owner-unauthorized';

function getStorage() {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getOwnerToken() {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const token = storage.getItem(OWNER_TOKEN_KEY);
    return token && token.trim() ? token.trim() : null;
  } catch {
    return null;
  }
}

export function getOwnerUser() {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(OWNER_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function setOwnerSession(token, user) {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(OWNER_TOKEN_KEY, token);
    if (user) {
      storage.setItem(OWNER_USER_KEY, JSON.stringify(user));
    } else {
      storage.removeItem(OWNER_USER_KEY);
    }
  } catch {
    // Ignore storage quota/availability errors
  }
}

export function clearOwnerSession() {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(OWNER_TOKEN_KEY);
    storage.removeItem(OWNER_USER_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function notifyOwnerUnauthorized() {
  clearOwnerSession();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OWNER_UNAUTHORIZED_EVENT));
  }
}

