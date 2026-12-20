import { subscribeAdminPush, unsubscribeAdminPush } from './api';

export function isPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function getNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function getPushRegistration() {
  if (!isPushSupported()) return null;
  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  return registration;
}

export async function getExistingPushSubscription() {
  if (!isPushSupported()) return null;
  const registration = await getPushRegistration();
  if (!registration) return null;
  return registration.pushManager.getSubscription();
}

export function serializeSubscription(subscription) {
  if (!subscription) return null;
  const json = typeof subscription.toJSON === 'function' ? subscription.toJSON() : null;
  const endpoint = json?.endpoint || subscription.endpoint;
  const p256dh = json?.keys?.p256dh;
  const auth = json?.keys?.auth;

  if (!endpoint || !p256dh || !auth) {
    return null;
  }

  return {
    endpoint,
    keys: { p256dh, auth },
    user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
  };
}

export async function subscribeDeviceToPush(publicKey) {
  if (!isPushSupported()) {
    throw new Error('Browser ini belum mendukung notifikasi push.');
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

  if (permission !== 'granted') {
    const err = new Error('Izin notifikasi belum diberikan di browser.');
    err.code = 'PERMISSION_DENIED';
    err.permission = permission;
    throw err;
  }

  const registration = await getPushRegistration();
  let subscription = await registration.pushManager.getSubscription();

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const payload = serializeSubscription(subscription);
  if (!payload) {
    throw new Error('Gagal membaca kunci langganan notifikasi dari browser.');
  }

  await subscribeAdminPush(payload);
  return subscription;
}

export async function unsubscribeDeviceFromPush() {
  if (!isPushSupported()) return false;
  const registration = await navigator.serviceWorker.getRegistration('/');
  if (!registration) return false;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return false;

  try {
    await unsubscribeAdminPush(subscription.endpoint);
  } catch {
    // Tetap hapus langganan lokal browser agar tombol Matikan selalu responsif
  }

  await subscription.unsubscribe();
  return true;
}

export async function syncActivePushSubscription(publicKey) {
  if (!isPushSupported() || Notification.permission !== 'granted' || !publicKey) {
    return false;
  }
  const subscription = await getExistingPushSubscription();
  if (!subscription) return false;

  const payload = serializeSubscription(subscription);
  if (!payload) return false;

  await subscribeAdminPush(payload);
  return true;
}

