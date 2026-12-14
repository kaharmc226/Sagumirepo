import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import {
  notifyNewOrder,
  resetPushTestAdapters,
  setPushTestAdapters,
} from '../src/services/pushService.js';

let server;
let baseUrl;
let ownerToken;
let originalVapidPublicKey;
let originalVapidPrivateKey;

const TEST_OWNER_ID = '11111111-1111-4111-8111-111111111111';
const memorySubscriptions = new Map();
const deliveredNotifications = [];
let mockSendError = null;

function installMemoryAdapters() {
  setPushTestAdapters({
    store: {
      async upsertSubscription({ ownerUserId, endpoint, p256dh, auth, userAgent }) {
        const record = {
          id: `sub-${memorySubscriptions.size + 1}`,
          owner_user_id: ownerUserId,
          endpoint,
          p256dh,
          auth,
          user_agent: userAgent || null,
          updated_at: new Date().toISOString(),
        };
        memorySubscriptions.set(endpoint, record);
        return record;
      },
      async deleteSubscription({ ownerUserId, endpoint }) {
        const existing = memorySubscriptions.get(endpoint);
        if (!existing) return;
        if (!ownerUserId || existing.owner_user_id === ownerUserId) {
          memorySubscriptions.delete(endpoint);
        }
      },
      async listSubscriptions(ownerUserId = null) {
        const all = Array.from(memorySubscriptions.values());
        return ownerUserId ? all.filter((item) => item.owner_user_id === ownerUserId) : all;
      },
    },
    async sender(subscription, payloadString) {
      if (mockSendError) {
        throw mockSendError;
      }
      deliveredNotifications.push({
        endpoint: subscription.endpoint,
        payload: JSON.parse(payloadString),
      });
    },
  });
}

before(async () => {
  originalVapidPublicKey = env.vapidPublicKey;
  originalVapidPrivateKey = env.vapidPrivateKey;

  ownerToken = jwt.sign(
    { sub: TEST_OWNER_ID, email: 'qa-push@sagumi.test', role: 'owner' },
    env.jwtSecret,
    { expiresIn: '1h' },
  );

  installMemoryAdapters();

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const address = server.address();
      baseUrl = `http://127.0.0.1:${address.port}`;
      resolve();
    });
  });
});

after(async () => {
  env.vapidPublicKey = originalVapidPublicKey;
  env.vapidPrivateKey = originalVapidPrivateKey;
  resetPushTestAdapters();

  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('1. Unauthenticated requests to /api/v1/admin/push/* return 401 UNAUTHORIZED', async () => {
  const res = await fetch(`${baseUrl}/api/v1/admin/push/public-key`);
  const json = await res.json();
  assert.equal(res.status, 401);
  assert.equal(json.success, false);
  assert.equal(json.error.code, 'UNAUTHORIZED');
});

test('2. GET /api/v1/admin/push/public-key reflects configured vs unconfigured VAPID keys', async () => {
  env.vapidPublicKey = '';
  env.vapidPrivateKey = '';

  const resDisabled = await fetch(`${baseUrl}/api/v1/admin/push/public-key`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const jsonDisabled = await resDisabled.json();
  assert.equal(resDisabled.status, 200);
  assert.deepEqual(jsonDisabled, {
    success: true,
    data: { enabled: false, public_key: null },
  });

  env.vapidPublicKey = 'test-public-key-123';
  env.vapidPrivateKey = 'test-private-key-456';

  const resEnabled = await fetch(`${baseUrl}/api/v1/admin/push/public-key`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const jsonEnabled = await resEnabled.json();
  assert.equal(resEnabled.status, 200);
  assert.deepEqual(jsonEnabled, {
    success: true,
    data: { enabled: true, public_key: 'test-public-key-123' },
  });
});

test('3. POST /api/v1/admin/push/subscribe validates payload and saves subscription', async () => {
  env.vapidPublicKey = 'test-public-key-123';
  env.vapidPrivateKey = 'test-private-key-456';
  memorySubscriptions.clear();

  const badRes = await fetch(`${baseUrl}/api/v1/admin/push/subscribe`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ endpoint: 'not-a-url' }),
  });
  const badJson = await badRes.json();
  assert.equal(badRes.status, 400);
  assert.equal(badJson.error.code, 'VALIDATION_ERROR');

  const endpoint = 'https://fcm.googleapis.com/fcm/send/qa-endpoint-1';
  const okRes = await fetch(`${baseUrl}/api/v1/admin/push/subscribe`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      endpoint,
      keys: {
        p256dh: 'BOr7DummyPublicKeyStringForPushTesting123456',
        auth: 'DummyAuthSecret7890',
      },
    }),
  });
  const okJson = await okRes.json();
  assert.equal(okRes.status, 201);
  assert.deepEqual(okJson, {
    success: true,
    data: { subscribed: true, endpoint },
  });
  assert.equal(memorySubscriptions.size, 1);
});

test('4. POST /api/v1/admin/push/test sends notification and auto-removes 410 expired subscriptions', async () => {
  env.vapidPublicKey = 'test-public-key-123';
  env.vapidPrivateKey = 'test-private-key-456';
  deliveredNotifications.length = 0;
  mockSendError = null;

  const resOk = await fetch(`${baseUrl}/api/v1/admin/push/test`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const jsonOk = await resOk.json();
  assert.equal(resOk.status, 200);
  assert.deepEqual(jsonOk, {
    success: true,
    data: { sent: 1, removed: 0, total: 1 },
  });
  assert.equal(deliveredNotifications.length, 1);
  assert.equal(deliveredNotifications[0].payload.title, 'Tes Notifikasi Sagumi');

  const goneErr = new Error('Subscription expired');
  goneErr.statusCode = 410;
  mockSendError = goneErr;

  const resGone = await fetch(`${baseUrl}/api/v1/admin/push/test`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const jsonGone = await resGone.json();
  assert.equal(resGone.status, 200);
  assert.deepEqual(jsonGone, {
    success: true,
    data: { sent: 0, removed: 1, total: 1 },
  });
  assert.equal(memorySubscriptions.size, 0);
  mockSendError = null;
});

test('5. DELETE /api/v1/admin/push/unsubscribe removes subscription cleanly', async () => {
  const endpoint = 'https://fcm.googleapis.com/fcm/send/qa-endpoint-2';
  memorySubscriptions.set(endpoint, {
    id: 'sub-2',
    owner_user_id: TEST_OWNER_ID,
    endpoint,
    p256dh: 'BOr7DummyPublicKeyStringForPushTesting123456',
    auth: 'DummyAuthSecret7890',
  });

  const res = await fetch(`${baseUrl}/api/v1/admin/push/unsubscribe`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ endpoint }),
  });
  const json = await res.json();
  assert.equal(res.status, 200);
  assert.deepEqual(json, {
    success: true,
    data: { subscribed: false },
  });
  assert.equal(memorySubscriptions.has(endpoint), false);
});

test('6. notifyNewOrder builds order + low-stock payload and never throws when delivery fails', async () => {
  env.vapidPublicKey = 'test-public-key-123';
  env.vapidPrivateKey = 'test-private-key-456';
  memorySubscriptions.clear();
  deliveredNotifications.length = 0;
  mockSendError = null;

  memorySubscriptions.set('https://push.example/device-1', {
    id: 'sub-3',
    owner_user_id: TEST_OWNER_ID,
    endpoint: 'https://push.example/device-1',
    p256dh: 'BOr7DummyPublicKeyStringForPushTesting123456',
    auth: 'DummyAuthSecret7890',
  });

  const result = await notifyNewOrder({
    referenceCode: 'SGM-20261214-ABCD',
    customerName: 'Budi Santoso',
    total: 54000,
    items: [
      { product_name_snapshot: 'Biskuit Sagu Cokelat', qty: 2 },
      { product_name_snapshot: 'Teng-Teng Cokelat Mete', qty: 1 },
    ],
    lowStockProducts: [{ name: 'Biskuit Sagu Cokelat', remaining: 3 }],
  });

  assert.equal(result.sent, 1);
  assert.equal(deliveredNotifications.length, 1);
  const { payload } = deliveredNotifications[0];
  assert.equal(payload.title, 'Pesanan Baru · SGM-20261214-ABCD');
  assert.match(payload.body, /Budi Santoso/);
  assert.match(payload.body, /2x Biskuit Sagu Cokelat \(\+1 lainnya\)/);
  assert.match(payload.body, /Stok menipis: Biskuit Sagu Cokelat \(3\)/);
  assert.equal(payload.url, '/admin?status=MENUNGGU_KONFIRMASI');

  mockSendError = new Error('Transient push gateway error');
  const safeResult = await notifyNewOrder({
    referenceCode: 'SGM-20261214-FAIL',
    customerName: 'Ani',
    total: 17000,
    items: [{ product_name_snapshot: 'Biskuit Sagu Mete', qty: 1 }],
  });
  assert.equal(safeResult.sent, 0);
  mockSendError = null;
});

