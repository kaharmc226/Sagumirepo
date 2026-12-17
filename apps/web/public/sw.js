/* global self, clients */

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function parsePushPayload(event) {
  if (!event.data) {
    return {
      title: 'Pesanan Baru Masuk — Sagumi',
      body: 'Ada pesanan baru yang menunggu konfirmasi.',
      url: '/admin?status=MENUNGGU_KONFIRMASI',
    };
  }

  try {
    return event.data.json();
  } catch {
    return {
      title: 'Pesanan Baru Masuk — Sagumi',
      body: event.data.text() || 'Ada pesanan baru yang menunggu konfirmasi.',
      url: '/admin?status=MENUNGGU_KONFIRMASI',
    };
  }
}

self.addEventListener('push', (event) => {
  const payload = parsePushPayload(event);
  const title = payload.title || 'Pesanan Baru Masuk — Sagumi';
  const targetUrl = payload.url || '/admin?status=MENUNGGU_KONFIRMASI';

  const options = {
    body: payload.body || 'Ada pesanan baru yang menunggu konfirmasi.',
    icon: payload.icon || '/icon-192.png',
    badge: payload.badge || '/icon-192.png',
    tag: payload.tag || 'sagumi-order-notification',
    renotify: true,
    data: {
      url: targetUrl,
      reference_code: payload.reference_code || null,
      type: payload.type || 'new_order',
    },
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options),
      clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
        for (const client of windowClients) {
          client.postMessage({
            type: 'SAGUMI_NEW_ORDER',
            payload,
          });
        }
      }),
    ]),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetPath = data.url || '/admin?status=MENUNGGU_KONFIRMASI';
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      const adminClient = windowClients.find((client) => {
        try {
          const parsed = new URL(client.url);
          return parsed.origin === self.location.origin && parsed.pathname.startsWith('/admin');
        } catch {
          return false;
        }
      });

      if (adminClient && 'focus' in adminClient) {
        adminClient.postMessage({
          type: 'SAGUMI_OPEN_ORDERS',
          url: targetPath,
          payload: data,
        });
        return adminClient.focus();
      }

      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }

      return undefined;
    }),
  );
});

