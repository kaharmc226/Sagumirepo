import {
  fetchAdminPushPublicKey,
  subscribeAdminPush,
  unsubscribeAdminPush,
} from './api';

const SERVICE_WORKER_PATH = '/sw.js';

/**
 * Convert a base64url-encoded VAPID public key string into a Uint8Array for PushManager.subscribe.
 */
function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replaceAll('-', '+').replaceAll('_', '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Return true when this browser supports Service Workers, PushManager, and Web Notifications.
 */
export function isPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/**
 * Detect iOS Safari when not opened from Add to Home Screen (where Apple blocks Web Push).
 */
export function isIosSafariNotStandalone() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const isStandalone =
    window.navigator.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches;
  return !isStandalone;
}

async function getReadyRegistration() {
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (!existing) {
    await navigator.serviceWorker.register(SERVICE_WORKER_PATH, { scope: '/' });
  }
  return navigator.serviceWorker.ready;
}

/**
 * Check current browser push status alongside server VAPID availability.
 */
export async function getOwnerPushStatus() {
  if (!isPushSupported()) {
    return {
      supported: false,
      needsHomeScreen: isIosSafariNotStandalone(),
      enabledOnServer: false,
      permission: typeof Notification !== 'undefined' ? Notification.permission : 'default',
      subscribed: false,
    };
  }

  const serverConfig = await fetchAdminPushPublicKey();
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = registration ? await registration.pushManager.getSubscription() : null;

  return {
    supported: true,
    needsHomeScreen: isIosSafariNotStandalone(),
    enabledOnServer: Boolean(serverConfig?.enabled && serverConfig?.public_key),
    permission: Notification.permission,
    subscribed: Boolean(subscription),
  };
}

/**
 * Request notification permission, subscribe the browser Service Worker, and save to backend.
 */
export async function enableOwnerPush() {
  if (!isPushSupported()) {
    throw new Error(
      isIosSafariNotStandalone()
        ? 'Di iPhone/iPad, ketuk Share lalu "Add to Home Screen" dahulu untuk mengaktifkan notifikasi.'
        : 'Browser ini belum mendukung Web Push Notification.',
    );
  }

  const serverConfig = await fetchAdminPushPublicKey();
  if (!serverConfig?.enabled || !serverConfig?.public_key) {
    throw new Error('Notifikasi push belum aktif di server (VAPID key belum dikonfigurasi).');
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Izin notifikasi ditolak browser. Aktifkan izin notifikasi di pengaturan situs browser.'
        : 'Izin notifikasi belum diberikan.',
    );
  }

  const registration = await getReadyRegistration();
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(serverConfig.public_key),
    });
  }

  const json = subscription.toJSON();
  await subscribeAdminPush({
    endpoint: json.endpoint,
    keys: json.keys,
  });

  return { subscribed: true };
}

/**
 * Unsubscribe this browser from Owner push notifications and delete it from backend.
 */
export async function disableOwnerPush() {
  if (!isPushSupported()) return { subscribed: false };

  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = registration ? await registration.pushManager.getSubscription() : null;
  if (!subscription) return { subscribed: false };

  const endpoint = subscription.endpoint;
  await unsubscribeAdminPush(endpoint);
  await subscription.unsubscribe().catch(() => false);
  return { subscribed: false };
}

