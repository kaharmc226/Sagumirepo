import { clearOwnerSession } from './auth';
import { unsubscribeDeviceFromPush } from './pushNotifications';

/**
 * Best-effort unsubscribe of this device from Owner push notifications, then clear the session.
 * Logout always proceeds even if the push cleanup fails or is slow.
 */
export async function logoutOwnerSession() {
  try {
    await Promise.race([
      unsubscribeDeviceFromPush().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]);
  } catch {
    // Logout must always proceed
  }
  clearOwnerSession();
}
