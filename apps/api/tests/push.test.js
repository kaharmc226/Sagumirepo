import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import {
  buildNewOrderPushPayload,
  notifyOwnersOfNewOrder,
  sendPushToSubscriptions,
} from '../src/services/pushService.js';

let server;
let baseUrl;
let ownerToken;

before(async () => {
  ownerToken = jwt.sign(
    { sub: '00000000-0000-4000-8000-000000000001', email: 'owner@sagumi.test', role: 'owner' },
    env.jwtSecret,
    { expiresIn: '1h' },
  );

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const address = server.address();
      baseUrl = `http://127.0.0.1:${address.port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('1. Unauthenticated /api/v1/admin/push/* endpoints return 401 UNAUTHORIZED', async () => {
  const routes = [
    { method: 'GET', path: '/api/v1/admin/push/config' },
    { method: 'POST', path: '/api/v1/admin/push/subscribe', body: {} },
    { method: 'DELETE', path: '/api/v1/admin/push/subscribe', body: {} },
    { method: 'POST', path: '/api/v1/admin/push/test' },
  ];

  for (const route of routes) {
    const res = await fetch(`${baseUrl}${route.path}`, {
      method: route.method,
      headers: route.body ? { 'Content-Type': 'application/json' } : undefined,
      body: route.body ? JSON.stringify(route.body) : undefined,
    });
    const json = await res.json();
    assert.equal(res.status, 401);
    assert.equal(json.success, false);
    assert.equal(json.error.code, 'UNAUTHORIZED');
  }
});

test('2. GET /api/v1/admin/push/config reflects VAPID configuration safely', async () => {
  const originalPub = env.vapidPublicKey;
  const originalPriv = env.vapidPrivateKey;
  const originalSubj = env.vapidSubject;

  try {
    env.vapidPublicKey = '';
    env.vapidPrivateKey = '';
    env.vapidSubject = 'mailto:owner@sagumi.id';

    const unconfiguredRes = await fetch(`${baseUrl}/api/v1/admin/push/config`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const unconfiguredJson = await unconfiguredRes.json();
    assert.equal(unconfiguredRes.status, 200);
    assert.equal(unconfiguredJson.success, true);
    assert.deepEqual(unconfiguredJson.data, { configured: false, public_key: null });

    env.vapidPublicKey = 'BTestPublicKeyExample1234567890';
    env.vapidPrivateKey = 'TestPrivateKeyExample1234567890';
    env.vapidSubject = 'mailto:owner@sagumi.id';

    const configuredRes = await fetch(`${baseUrl}/api/v1/admin/push/config`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const configuredJson = await configuredRes.json();
    assert.equal(configuredRes.status, 200);
    assert.equal(configuredJson.success, true);
    assert.deepEqual(configuredJson.data, {
      configured: true,
      public_key: 'BTestPublicKeyExample1234567890',
    });
  } finally {
    env.vapidPublicKey = originalPub;
    env.vapidPrivateKey = originalPriv;
    env.vapidSubject = originalSubj;
  }
});

test('3. POST /api/v1/admin/push/subscribe rejects non-HTTPS endpoint or missing keys', async () => {
  const badEndpointRes = await fetch(`${baseUrl}/api/v1/admin/push/subscribe`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({
      endpoint: 'http://insecure.push.example/sub/123',
      keys: {
        p256dh: 'BTestP256dhKeyValue1234567890',
        auth: 'AuthSecret1234',
      },
    }),
  });
  const badEndpointJson = await badEndpointRes.json();
  assert.equal(badEndpointRes.status, 400);
  assert.equal(badEndpointJson.error.code, 'VALIDATION_ERROR');

  const missingKeysRes = await fetch(`${baseUrl}/api/v1/admin/push/subscribe`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
    }),
  });
  const missingKeysJson = await missingKeysRes.json();
  assert.equal(missingKeysRes.status, 400);
  assert.equal(missingKeysJson.error.code, 'VALIDATION_ERROR');
});

test('4. DELETE /api/v1/admin/push/subscribe rejects invalid or missing endpoint', async () => {
  const res = await fetch(`${baseUrl}/api/v1/admin/push/subscribe`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({ endpoint: 'not-a-url' }),
  });
  const json = await res.json();
  assert.equal(res.status, 400);
  assert.equal(json.error.code, 'VALIDATION_ERROR');
});

test('5. POST /api/v1/admin/push/test returns 503 PUSH_NOT_CONFIGURED when VAPID is unset', async () => {
  const originalPub = env.vapidPublicKey;
  const originalPriv = env.vapidPrivateKey;

  try {
    env.vapidPublicKey = '';
    env.vapidPrivateKey = '';

    const res = await fetch(`${baseUrl}/api/v1/admin/push/test`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const json = await res.json();
    assert.equal(res.status, 503);
    assert.equal(json.success, false);
    assert.equal(json.error.code, 'PUSH_NOT_CONFIGURED');
  } finally {
    env.vapidPublicKey = originalPub;
    env.vapidPrivateKey = originalPriv;
  }
});

test('6. buildNewOrderPushPayload formats title, body, url, and tag cleanly', () => {
  const payload = buildNewOrderPushPayload(
    {
      id: 'order-uuid-1',
      reference_code: 'SGM-20261216-ABCD1234',
      customer_name: 'Siti Aminah',
      total: 45000,
    },
    [
      { product_id: 'p1', qty: 2 },
      { product_id: 'p2', qty: 1 },
    ],
  );

  assert.equal(payload.type, 'new_order');
  assert.equal(payload.title, 'Pesanan Baru Masuk — Sagumi');
  assert.equal(
    payload.body,
    'Siti Aminah · 3 item · Rp 45.000 (SGM-20261216-ABCD1234)',
  );
  assert.equal(payload.url, '/admin?status=MENUNGGU_KONFIRMASI');
  assert.equal(payload.tag, 'sagumi-order-SGM-20261216-ABCD1234');
  assert.equal(payload.reference_code, 'SGM-20261216-ABCD1234');
});

test('7. sendPushToSubscriptions sends active pushes and deletes stale 410/404 endpoints', async () => {
  const sentEndpoints = [];
  let deletedEndpoints = [];

  const mockWebPush = {
    setVapidDetails() {},
    async sendNotification(sub) {
      sentEndpoints.push(sub.endpoint);
      if (sub.endpoint.endsWith('/gone-410')) {
        const err = new Error('Gone');
        err.statusCode = 410;
        throw err;
      }
      if (sub.endpoint.endsWith('/not-found-404')) {
        const err = new Error('Not Found');
        err.statusCode = 404;
        throw err;
      }
      if (sub.endpoint.endsWith('/temp-500')) {
        const err = new Error('Server Error');
        err.statusCode = 500;
        throw err;
      }
      return { statusCode: 201 };
    },
  };

  const mockSupabase = {
    from(table) {
      assert.equal(table, 'owner_push_subscriptions');
      return {
        delete() {
          return {
            async in(col, values) {
              assert.equal(col, 'endpoint');
              deletedEndpoints = values;
              return { error: null };
            },
          };
        },
      };
    },
  };

  const config = {
    vapidPublicKey: 'BTestPublicKey',
    vapidPrivateKey: 'TestPrivateKey',
    vapidSubject: 'mailto:owner@sagumi.id',
  };

  const subs = [
    { endpoint: 'https://push.example/ok', p256dh: 'p1', auth: 'a1' },
    { endpoint: 'https://push.example/gone-410', p256dh: 'p2', auth: 'a2' },
    { endpoint: 'https://push.example/not-found-404', p256dh: 'p3', auth: 'a3' },
    { endpoint: 'https://push.example/temp-500', p256dh: 'p4', auth: 'a4' },
  ];

  const summary = await sendPushToSubscriptions(
    subs,
    { title: 'Test' },
    { webPushClient: mockWebPush, supabaseClient: mockSupabase, config },
  );

  assert.equal(sentEndpoints.length, 4);
  assert.deepEqual(summary, { sent: 1, failed: 3, removed: 2 });
  assert.deepEqual(deletedEndpoints, [
    'https://push.example/gone-410',
    'https://push.example/not-found-404',
  ]);
});

test('8. notifyOwnersOfNewOrder never throws even when Supabase or web-push rejects', async () => {
  const failingSupabase = {
    from() {
      return {
        select() {
          return Promise.reject(new Error('Network failure'));
        },
      };
    },
  };

  const result = await notifyOwnersOfNewOrder(
    { id: '1', reference_code: 'SGM-20261216-00000001', customer_name: 'Budi', total: 15000 },
    [{ qty: 1 }],
    {
      supabaseClient: failingSupabase,
      config: {
        vapidPublicKey: 'BTestPublicKey',
        vapidPrivateKey: 'TestPrivateKey',
        vapidSubject: 'mailto:owner@sagumi.id',
      },
    },
  );

  assert.deepEqual(result, { sent: 0, failed: 0, removed: 0 });
});

