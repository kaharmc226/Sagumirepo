import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { supabase } from '../src/config/supabase.js';

// Tiny valid 10x10 PNG
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';

let server;
let baseUrl;
let testOwner;
let ownerToken;
let uploadedProofPath;
let orderA;
let orderB;

before(async () => {
  const suffix = randomBytes(4).toString('hex').toUpperCase();
  const testEmail = `qa-be08-${suffix.toLowerCase()}@sagumi.test`;
  const passwordHash = await bcrypt.hash('QaBe08Password123!', 10);

  const { data: owner, error: ownerErr } = await supabase
    .from('owner_users')
    .insert({
      email: testEmail,
      password_hash: passwordHash,
      name: 'QA Owner BE-08',
    })
    .select('id, email, name')
    .single();

  if (ownerErr) {
    throw new Error(`Failed to create test owner user: ${ownerErr.message}`);
  }
  testOwner = owner;
  ownerToken = jwt.sign(
    { sub: owner.id, email: owner.email, role: 'owner' },
    env.jwtSecret,
    { expiresIn: '1h' },
  );

  uploadedProofPath = `proofs/qa-be08-${suffix.toLowerCase()}.png`;
  const pngBuffer = Buffer.from(TINY_PNG_BASE64, 'base64');
  const { error: uploadErr } = await supabase.storage
    .from(env.supabaseStorageBucket)
    .upload(uploadedProofPath, pngBuffer, {
      contentType: 'image/png',
      upsert: true,
    });

  if (uploadErr) {
    throw new Error(`Failed to upload test proof: ${uploadErr.message}`);
  }

  const refA = `SGM-QA-${suffix}A`;
  const refB = `SGM-QA-${suffix}B`;

  const { data: insertedOrders, error: ordersErr } = await supabase
    .from('orders')
    .insert([
      {
        reference_code: refA,
        customer_name: 'Pelanggan QA A',
        customer_phone: '081200000001',
        address: 'Jl. QA Testing No. 1, Kendari',
        notes: 'Catatan order A',
        subtotal: 30000,
        shipping_fee: 0,
        total: 30000,
        payment_proof_url: uploadedProofPath,
        status: 'MENUNGGU_KONFIRMASI',
        created_at: '2026-01-01T00:00:00Z',
      },
      {
        reference_code: refB,
        customer_name: 'Pelanggan QA B',
        customer_phone: '081200000002',
        address: 'Jl. QA Testing No. 2, Kendari',
        notes: null,
        subtotal: 16000,
        shipping_fee: 0,
        total: 16000,
        payment_proof_url: uploadedProofPath,
        status: 'MENUNGGU_KONFIRMASI',
        created_at: '2026-01-01T00:05:00Z',
      },
    ])
    .select('id, reference_code, status, total, created_at');

  if (ordersErr) {
    throw new Error(`Failed to insert test orders: ${ordersErr.message}`);
  }

  orderA = insertedOrders.find((o) => o.reference_code === refA);
  orderB = insertedOrders.find((o) => o.reference_code === refB);

  const { error: itemsErr } = await supabase.from('order_items').insert([
    {
      order_id: orderA.id,
      product_id: null,
      product_name_snapshot: 'Keripik Sagu Original',
      qty: 2,
      unit_price: 15000,
      line_total: 30000,
    },
    {
      order_id: orderB.id,
      product_id: null,
      product_name_snapshot: 'Keripik Sagu Pedas',
      qty: 1,
      unit_price: 16000,
      line_total: 16000,
    },
  ]);

  if (itemsErr) {
    throw new Error(`Failed to insert test order items: ${itemsErr.message}`);
  }

  const { error: historyErr } = await supabase.from('order_status_history').insert([
    {
      order_id: orderA.id,
      status: 'MENUNGGU_KONFIRMASI',
      note: 'Pesanan diterima',
      changed_by: 'system',
      created_at: '2026-01-01T00:00:00Z',
    },
    {
      order_id: orderB.id,
      status: 'MENUNGGU_KONFIRMASI',
      note: 'Pesanan diterima',
      changed_by: 'system',
      created_at: '2026-01-01T00:05:00Z',
    },
  ]);

  if (historyErr) {
    throw new Error(`Failed to insert test order history: ${historyErr.message}`);
  }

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

  const orderIds = [orderA?.id, orderB?.id].filter(Boolean);
  if (orderIds.length > 0) {
    await supabase.from('orders').delete().in('id', orderIds);
  }
  if (testOwner?.id) {
    await supabase.from('owner_users').delete().eq('id', testOwner.id);
  }
  if (uploadedProofPath) {
    await supabase.storage.from(env.supabaseStorageBucket).remove([uploadedProofPath]);
  }
});

test('1. Unauthenticated requests to admin orders endpoints return 401 UNAUTHORIZED', async () => {
  const endpoints = [
    { method: 'GET', path: '/api/v1/admin/orders' },
    { method: 'GET', path: `/api/v1/admin/orders/${orderA.id}` },
    { method: 'PATCH', path: `/api/v1/admin/orders/${orderA.id}/status`, body: { status: 'DIPROSES' } },
  ];

  for (const ep of endpoints) {
    const res = await fetch(`${baseUrl}${ep.path}`, {
      method: ep.method,
      headers: ep.body ? { 'Content-Type': 'application/json' } : undefined,
      body: ep.body ? JSON.stringify(ep.body) : undefined,
    });
    const json = await res.json();
    assert.equal(res.status, 401);
    assert.equal(json.success, false);
    assert.equal(json.error.code, 'UNAUTHORIZED');
  }
});

test('2. GET /api/v1/admin/orders returns FIFO order (created_at ASC) with items summary and meta', async () => {
  const res = await fetch(`${baseUrl}/api/v1/admin/orders?limit=100`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const json = await res.json();

  assert.equal(res.status, 200);
  assert.equal(json.success, true);
  assert.ok(Array.isArray(json.data));
  assert.equal(json.meta.page, 1);
  assert.equal(json.meta.limit, 100);
  assert.ok(json.meta.total >= 2);
  assert.equal(typeof json.meta.status_counts?.ALL, 'number');
  const summedCounts =
    (json.meta.status_counts.MENUNGGU_KONFIRMASI ?? 0) +
    (json.meta.status_counts.DIPROSES ?? 0) +
    (json.meta.status_counts.SIAP_DIKIRIM ?? 0) +
    (json.meta.status_counts.SELESAI ?? 0) +
    (json.meta.status_counts.DIBATALKAN ?? 0);
  assert.equal(json.meta.status_counts.ALL, summedCounts);
  assert.ok(json.meta.status_counts.MENUNGGU_KONFIRMASI >= 2);

  const idxA = json.data.findIndex((o) => o.id === orderA.id);
  const idxB = json.data.findIndex((o) => o.id === orderB.id);
  assert.ok(idxA !== -1, 'orderA should appear in FIFO list');
  assert.ok(idxB !== -1, 'orderB should appear in FIFO list');
  assert.ok(idxA < idxB, 'orderA (older created_at) must appear before orderB');

  const rowA = json.data[idxA];
  assert.equal(rowA.reference_code, orderA.reference_code);
  assert.equal(rowA.customer_name, 'Pelanggan QA A');
  assert.equal(rowA.order_items, undefined);
  assert.deepEqual(rowA.items, [
    {
      product_id: null,
      product_name: 'Keripik Sagu Original',
      qty: 2,
      unit_price: 15000,
      line_total: 30000,
    },
  ]);
});

test('3. GET /api/v1/admin/orders supports status filter & pagination, and rejects invalid status', async () => {
  const filteredRes = await fetch(
    `${baseUrl}/api/v1/admin/orders?status=MENUNGGU_KONFIRMASI&page=1&limit=1`,
    { headers: { Authorization: `Bearer ${ownerToken}` } },
  );
  const filteredJson = await filteredRes.json();

  assert.equal(filteredRes.status, 200);
  assert.equal(filteredJson.success, true);
  assert.equal(filteredJson.data.length, 1);
  assert.ok(filteredJson.meta.status_counts?.ALL >= filteredJson.meta.total);
  assert.equal(filteredJson.data[0].status, 'MENUNGGU_KONFIRMASI');
  assert.equal(filteredJson.meta.page, 1);
  assert.equal(filteredJson.meta.limit, 1);
  assert.ok(filteredJson.meta.total >= 2);

  const invalidRes = await fetch(`${baseUrl}/api/v1/admin/orders?status=UNKNOWN`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const invalidJson = await invalidRes.json();

  assert.equal(invalidRes.status, 400);
  assert.equal(invalidJson.success, false);
  assert.equal(invalidJson.error.code, 'VALIDATION_ERROR');
});

test('4. GET /api/v1/admin/orders/:id returns full detail, items, history, and working Signed URL', async () => {
  const res = await fetch(`${baseUrl}/api/v1/admin/orders/${orderA.id}`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const json = await res.json();

  assert.equal(res.status, 200);
  assert.equal(json.success, true);
  assert.equal(json.data.id, orderA.id);
  assert.equal(json.data.customer_name, 'Pelanggan QA A');
  assert.equal(json.data.customer_phone, '081200000001');
  assert.equal(json.data.address, 'Jl. QA Testing No. 1, Kendari');
  assert.equal(json.data.notes, 'Catatan order A');
  assert.equal(json.data.payment_proof_url, uploadedProofPath);
  assert.equal(typeof json.data.payment_proof_signed_url, 'string');
  assert.ok(json.data.payment_proof_signed_url.startsWith('http'));
  assert.equal(json.data.items.length, 1);
  assert.equal(json.data.history.length, 1);

  const imgRes = await fetch(json.data.payment_proof_signed_url);
  assert.equal(imgRes.status, 200);
});

test('5. GET /api/v1/admin/orders/:id returns 404 for unknown UUID and 400 for malformed ID', async () => {
  const missingId = randomUUID();
  const notFoundRes = await fetch(`${baseUrl}/api/v1/admin/orders/${missingId}`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const notFoundJson = await notFoundRes.json();

  assert.equal(notFoundRes.status, 404);
  assert.equal(notFoundJson.success, false);
  assert.equal(notFoundJson.error.code, 'NOT_FOUND');

  const badIdRes = await fetch(`${baseUrl}/api/v1/admin/orders/not-a-uuid`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const badIdJson = await badIdRes.json();

  assert.equal(badIdRes.status, 400);
  assert.equal(badIdJson.success, false);
  assert.equal(badIdJson.error.code, 'VALIDATION_ERROR');
});

test('6. PATCH /api/v1/admin/orders/:id/status rejects illegal initial transitions with 400 INVALID_STATUS_TRANSITION', async () => {
  for (const targetStatus of ['SELESAI', 'MENUNGGU_KONFIRMASI']) {
    const res = await fetch(`${baseUrl}/api/v1/admin/orders/${orderA.id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: targetStatus }),
    });
    const json = await res.json();

    assert.equal(res.status, 400);
    assert.equal(json.success, false);
    assert.equal(json.error.code, 'INVALID_STATUS_TRANSITION');
  }
});

test('7. PATCH /api/v1/admin/orders/:id/status executes full valid flow and blocks illegal later transitions', async () => {
  const patchStatus = async (status, note) => {
    const res = await fetch(`${baseUrl}/api/v1/admin/orders/${orderA.id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status, note }),
    });
    return { status: res.status, json: await res.json() };
  };

  // MENUNGGU_KONFIRMASI -> DIPROSES
  const step1 = await patchStatus('DIPROSES', 'Bukti transfer valid, masuk antrian produksi');
  assert.equal(step1.status, 200);
  assert.equal(step1.json.success, true);
  assert.equal(step1.json.data.id, orderA.id);
  assert.equal(step1.json.data.status, 'DIPROSES');
  assert.ok(step1.json.data.updated_at);

  // DIPROSES -> SIAP_DIKIRIM
  const step2 = await patchStatus('SIAP_DIKIRIM', 'Pesanan selesai dikemas');
  assert.equal(step2.status, 200);
  assert.equal(step2.json.data.status, 'SIAP_DIKIRIM');

  // SIAP_DIKIRIM -> DIBATALKAN must be rejected
  const illegalCancel = await patchStatus('DIBATALKAN', 'Batal terlambat');
  assert.equal(illegalCancel.status, 400);
  assert.equal(illegalCancel.json.error.code, 'INVALID_STATUS_TRANSITION');

  // SIAP_DIKIRIM -> SELESAI
  const step3 = await patchStatus('SELESAI', 'Pesanan diterima pelanggan');
  assert.equal(step3.status, 200);
  assert.equal(step3.json.data.status, 'SELESAI');

  // SELESAI -> DIPROSES must be rejected
  const illegalReopen = await patchStatus('DIPROSES', 'Buka ulang');
  assert.equal(illegalReopen.status, 400);
  assert.equal(illegalReopen.json.error.code, 'INVALID_STATUS_TRANSITION');
});

test('8. Detail & public track endpoints reflect SELESAI and ordered history with changed_by', async () => {
  const detailRes = await fetch(`${baseUrl}/api/v1/admin/orders/${orderA.id}`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const detailJson = await detailRes.json();

  assert.equal(detailRes.status, 200);
  assert.equal(detailJson.data.status, 'SELESAI');
  assert.equal(detailJson.data.history.length, 4);
  assert.deepEqual(
    detailJson.data.history.map((h) => h.status),
    ['MENUNGGU_KONFIRMASI', 'DIPROSES', 'SIAP_DIKIRIM', 'SELESAI'],
  );
  assert.equal(detailJson.data.history[0].changed_by, 'system');
  assert.equal(detailJson.data.history[1].changed_by, testOwner.email);
  assert.equal(detailJson.data.history[2].changed_by, testOwner.email);
  assert.equal(detailJson.data.history[3].changed_by, testOwner.email);

  const trackRes = await fetch(`${baseUrl}/api/v1/orders/track/${orderA.reference_code}`);
  const trackJson = await trackRes.json();

  assert.equal(trackRes.status, 200);
  assert.equal(trackJson.data.status, 'SELESAI');
  assert.equal(trackJson.data.history.length, 4);
  assert.deepEqual(
    trackJson.data.history.map((h) => h.status),
    ['MENUNGGU_KONFIRMASI', 'DIPROSES', 'SIAP_DIKIRIM', 'SELESAI'],
  );
});

test('9. PATCH /api/v1/admin/orders/:id/status allows cancellation and blocks reopening from DIBATALKAN', async () => {
  const cancelRes = await fetch(`${baseUrl}/api/v1/admin/orders/${orderB.id}/status`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ status: 'DIBATALKAN', note: 'Bukti transfer tidak sesuai' }),
  });
  const cancelJson = await cancelRes.json();

  assert.equal(cancelRes.status, 200);
  assert.equal(cancelJson.success, true);
  assert.equal(cancelJson.data.status, 'DIBATALKAN');

  const reopenRes = await fetch(`${baseUrl}/api/v1/admin/orders/${orderB.id}/status`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ status: 'DIPROSES' }),
  });
  const reopenJson = await reopenRes.json();

  assert.equal(reopenRes.status, 400);
  assert.equal(reopenJson.success, false);
  assert.equal(reopenJson.error.code, 'INVALID_STATUS_TRANSITION');
});

