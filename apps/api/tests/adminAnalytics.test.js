import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import { after, before, test } from 'node:test';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { supabase } from '../src/config/supabase.js';

let server;
let baseUrl;
let testOwner;
let ownerToken;
let prodA;
let prodB;
const orderIds = [];

before(async () => {
  const hex = randomBytes(4).toString('hex');
  const testEmail = `qa-be09-${hex}@sagumi.test`;
  const passwordHash = await bcrypt.hash('QaBe09Password123!', 10);

  const { data: owner, error: ownerErr } = await supabase
    .from('owner_users')
    .insert({
      email: testEmail,
      password_hash: passwordHash,
      name: 'QA Owner BE-09',
    })
    .select('id, email')
    .single();
  if (ownerErr) throw new Error(`Failed to create test owner: ${ownerErr.message}`);
  testOwner = owner;

  ownerToken = jwt.sign(
    { sub: owner.id, email: owner.email, role: 'owner' },
    env.jwtSecret,
    { expiresIn: '1h' },
  );

  const { data: insertedProducts, error: prodErr } = await supabase
    .from('products')
    .insert([
      {
        name: `QA Sagu A ${hex}`,
        slug: `qa-sagu-a-${hex}`,
        description: 'Produk uji BE-09 A',
        price: 15000,
        is_available: true,
      },
      {
        name: `QA Sagu B ${hex}`,
        slug: `qa-sagu-b-${hex}`,
        description: 'Produk uji BE-09 B',
        price: 25000,
        is_available: true,
      },
    ])
    .select('id, name, slug, price');
  if (prodErr) throw new Error(`Failed to create test products: ${prodErr.message}`);

  prodA = insertedProducts.find((p) => p.slug === `qa-sagu-a-${hex}`);
  prodB = insertedProducts.find((p) => p.slug === `qa-sagu-b-${hex}`);

  const refPrefix = `SGM-QA9-${hex.toUpperCase()}`;
  const ordersPayload = [
    {
      reference_code: `${refPrefix}-1`,
      customer_name: 'QA Analytics 1',
      customer_phone: '081200000101',
      address: 'Jl. QA 1, Kendari',
      subtotal: 55000,
      shipping_fee: 0,
      total: 55000,
      status: 'SELESAI',
      created_at: '2025-06-01T08:00:00Z',
    },
    {
      reference_code: `${refPrefix}-2`,
      customer_name: 'QA Analytics 2',
      customer_phone: '081200000102',
      address: 'Jl. QA 2, Kendari',
      subtotal: 30000,
      shipping_fee: 0,
      total: 30000,
      status: 'MENUNGGU_KONFIRMASI',
      created_at: '2025-06-01T14:00:00Z',
    },
    {
      reference_code: `${refPrefix}-3`,
      customer_name: 'QA Analytics 3',
      customer_phone: '081200000103',
      address: 'Jl. QA 3, Kendari',
      subtotal: 50000,
      shipping_fee: 0,
      total: 50000,
      status: 'DIPROSES',
      created_at: '2025-06-03T10:00:00Z',
    },
    {
      reference_code: `${refPrefix}-4`,
      customer_name: 'QA Analytics 4 Cancelled',
      customer_phone: '081200000104',
      address: 'Jl. QA 4, Kendari',
      subtotal: 90000,
      shipping_fee: 0,
      total: 90000,
      status: 'DIBATALKAN',
      created_at: '2025-06-02T12:00:00Z',
    },
  ];

  const { data: insertedOrders, error: ordersErr } = await supabase
    .from('orders')
    .insert(ordersPayload)
    .select('id, reference_code');
  if (ordersErr) throw new Error(`Failed to create test orders: ${ordersErr.message}`);

  const byRef = new Map(insertedOrders.map((o) => [o.reference_code, o.id]));
  for (const row of insertedOrders) orderIds.push(row.id);

  const itemsPayload = [
    {
      order_id: byRef.get(`${refPrefix}-1`),
      product_id: prodA.id,
      product_name_snapshot: prodA.name,
      qty: 2,
      unit_price: 15000,
      line_total: 30000,
    },
    {
      order_id: byRef.get(`${refPrefix}-1`),
      product_id: prodB.id,
      product_name_snapshot: prodB.name,
      qty: 1,
      unit_price: 25000,
      line_total: 25000,
    },
    {
      order_id: byRef.get(`${refPrefix}-2`),
      product_id: prodA.id,
      product_name_snapshot: prodA.name,
      qty: 2,
      unit_price: 15000,
      line_total: 30000,
    },
    {
      order_id: byRef.get(`${refPrefix}-3`),
      product_id: prodB.id,
      product_name_snapshot: prodB.name,
      qty: 2,
      unit_price: 25000,
      line_total: 50000,
    },
    {
      order_id: byRef.get(`${refPrefix}-4`),
      product_id: prodA.id,
      product_name_snapshot: prodA.name,
      qty: 6,
      unit_price: 15000,
      line_total: 90000,
    },
  ];

  const { error: itemsErr } = await supabase.from('order_items').insert(itemsPayload);
  if (itemsErr) throw new Error(`Failed to insert test order items: ${itemsErr.message}`);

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
  if (orderIds.length > 0) {
    await supabase.from('orders').delete().in('id', orderIds);
  }
  const prodIds = [prodA?.id, prodB?.id].filter(Boolean);
  if (prodIds.length > 0) {
    await supabase.from('products').delete().in('id', prodIds);
  }
  if (testOwner?.id) {
    await supabase.from('owner_users').delete().eq('id', testOwner.id);
  }
});

test('1. Unauthenticated requests to analytics endpoints return 401 UNAUTHORIZED', async () => {
  for (const path of [
    '/api/v1/admin/analytics/summary',
    '/api/v1/admin/analytics/sales-trend',
    '/api/v1/admin/analytics/stock-forecast',
  ]) {
    const res = await fetch(`${baseUrl}${path}`);
    const json = await res.json();
    assert.equal(res.status, 401);
    assert.equal(json.success, false);
    assert.equal(json.error.code, 'UNAUTHORIZED');
  }
});

test('2. Invalid query parameters return 400 VALIDATION_ERROR', async () => {
  const invalidQueries = [
    '?start_date=2025/06/01',
    '?start_date=2025-02-30&end_date=2025-03-01',
    '?start_date=2025-06-10&end_date=2025-06-01',
    '?product_id=not-a-uuid',
  ];

  for (const qs of invalidQueries) {
    const res = await fetch(`${baseUrl}/api/v1/admin/analytics/summary${qs}`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const json = await res.json();
    assert.equal(res.status, 400);
    assert.equal(json.success, false);
    assert.equal(json.error.code, 'VALIDATION_ERROR');
  }
});

test('3. GET /api/v1/admin/analytics/summary excludes DIBATALKAN and aggregates KPIs + top_products', async () => {
  const res = await fetch(
    `${baseUrl}/api/v1/admin/analytics/summary?start_date=2025-06-01&end_date=2025-06-03`,
    { headers: { Authorization: `Bearer ${ownerToken}` } },
  );
  const json = await res.json();

  assert.equal(res.status, 200);
  assert.equal(json.success, true);
  assert.equal(json.data.total_orders, 3);
  assert.equal(json.data.total_revenue, 135000);
  assert.equal(json.data.average_order_value, 45000);
  assert.equal(json.data.pending_orders, 1);
  assert.deepEqual(json.data.top_products, [
    {
      product_id: prodB.id,
      name: prodB.name,
      total_qty: 3,
      total_revenue: 75000,
    },
    {
      product_id: prodA.id,
      name: prodA.name,
      total_qty: 4,
      total_revenue: 60000,
    },
  ]);
});

test('4. GET /api/v1/admin/analytics/summary filters accurately by product_id', async () => {
  const res = await fetch(
    `${baseUrl}/api/v1/admin/analytics/summary?start_date=2025-06-01&end_date=2025-06-03&product_id=${prodA.id}`,
    { headers: { Authorization: `Bearer ${ownerToken}` } },
  );
  const json = await res.json();

  assert.equal(res.status, 200);
  assert.equal(json.success, true);
  assert.equal(json.data.total_orders, 2);
  assert.equal(json.data.total_revenue, 60000);
  assert.equal(json.data.average_order_value, 30000);
  assert.equal(json.data.pending_orders, 1);
  assert.deepEqual(json.data.top_products, [
    {
      product_id: prodA.id,
      name: prodA.name,
      total_qty: 4,
      total_revenue: 60000,
    },
  ]);
});

test('5. GET /api/v1/admin/analytics/sales-trend returns continuous zero-filled daily points excluding DIBATALKAN', async () => {
  const res = await fetch(
    `${baseUrl}/api/v1/admin/analytics/sales-trend?start_date=2025-06-01&end_date=2025-06-03`,
    { headers: { Authorization: `Bearer ${ownerToken}` } },
  );
  const json = await res.json();

  assert.equal(res.status, 200);
  assert.equal(json.success, true);
  assert.equal(json.data.interval, 'daily');
  assert.deepEqual(json.data.points, [
    { date: '2025-06-01', total_orders: 2, total_revenue: 85000, total_qty: 5 },
    { date: '2025-06-02', total_orders: 0, total_revenue: 0, total_qty: 0 },
    { date: '2025-06-03', total_orders: 1, total_revenue: 50000, total_qty: 2 },
  ]);
});

test('6. GET /api/v1/admin/analytics/sales-trend filters accurately by product_id', async () => {
  const res = await fetch(
    `${baseUrl}/api/v1/admin/analytics/sales-trend?start_date=2025-06-01&end_date=2025-06-03&product_id=${prodA.id}`,
    { headers: { Authorization: `Bearer ${ownerToken}` } },
  );
  const json = await res.json();

  assert.equal(res.status, 200);
  assert.equal(json.success, true);
  assert.equal(json.data.interval, 'daily');
  assert.deepEqual(json.data.points, [
    { date: '2025-06-01', total_orders: 2, total_revenue: 60000, total_qty: 4 },
    { date: '2025-06-02', total_orders: 0, total_revenue: 0, total_qty: 0 },
    { date: '2025-06-03', total_orders: 0, total_revenue: 0, total_qty: 0 },
  ]);
});

test('7. Default 30-day window works when start_date and end_date are omitted', async () => {
  const [summaryRes, trendRes] = await Promise.all([
    fetch(`${baseUrl}/api/v1/admin/analytics/summary`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    }),
    fetch(`${baseUrl}/api/v1/admin/analytics/sales-trend`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    }),
  ]);

  const summaryJson = await summaryRes.json();
  const trendJson = await trendRes.json();

  assert.equal(summaryRes.status, 200);
  assert.equal(summaryJson.success, true);
  assert.equal(typeof summaryJson.data.total_orders, 'number');
  assert.equal(typeof summaryJson.data.total_revenue, 'number');

  assert.equal(trendRes.status, 200);
  assert.equal(trendJson.success, true);
  assert.equal(trendJson.data.interval, 'daily');
  assert.equal(trendJson.data.points.length, 30);
});

test('8. GET /api/v1/admin/analytics/stock-forecast validates query and proxies FastAPI forecast', async () => {
  const badDaysRes = await fetch(`${baseUrl}/api/v1/admin/analytics/stock-forecast?days=31`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(badDaysRes.status, 400);

  const badEventRes = await fetch(
    `${baseUrl}/api/v1/admin/analytics/stock-forecast?event_mode=invalid_mode`,
    { headers: { Authorization: `Bearer ${ownerToken}` } },
  );
  assert.equal(badEventRes.status, 400);

  const recordedUrls = [];
  let stubStatus = 200;
  const stubServer = http.createServer((req, res) => {
    recordedUrls.push({ url: req.url, apiKey: req.headers['x-internal-api-key'] });
    res.writeHead(stubStatus, { 'Content-Type': 'application/json' });
    if (stubStatus !== 200) {
      res.end(JSON.stringify({ detail: 'AI error' }));
      return;
    }
    res.end(
      JSON.stringify({
        horizon_days: 14,
        model_used: 'poisson_glm_event_phase_v2',
        start_date: '2026-12-15',
        event_mode: 'menjelang_lebaran',
        scenario_label: 'Menjelang Lebaran (H-14)',
        baseline_model: 'normal_scenario_same_model',
        items: [
          {
            product_id: prodA.id,
            product_name: prodA.name,
            avg_daily_sales: 12.5,
            predicted_demand: 175,
            recommended_stock: 202,
            baseline_predicted_demand: 140,
          },
        ],
      }),
    );
  });

  await new Promise((resolve) => stubServer.listen(0, '127.0.0.1', resolve));
  const stubPort = stubServer.address().port;
  const originalAiUrl = env.aiServiceUrl;
  env.aiServiceUrl = `http://127.0.0.1:${stubPort}`;

  try {
    const okRes = await fetch(
      `${baseUrl}/api/v1/admin/analytics/stock-forecast?days=14&event_mode=menjelang_lebaran`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    const okJson = await okRes.json();

    assert.equal(okRes.status, 200);
    assert.equal(okJson.success, true);
    assert.equal(okJson.data.horizon_days, 14);
    assert.equal(okJson.data.event_mode, 'menjelang_lebaran');
    assert.equal(okJson.data.model_used, 'poisson_glm_event_phase_v2');
    assert.equal(okJson.data.items.length, 1);
    assert.equal(okJson.data.items[0].recommended_stock, 202);
    assert.match(recordedUrls[0].url, /^\/forecast\/stock\?/);
    assert.match(recordedUrls[0].url, /days=14/);
    assert.match(recordedUrls[0].url, /event_mode=menjelang_lebaran/);

    // Legacy v1 alias should still pass validation and be proxied
    const legacyRes = await fetch(
      `${baseUrl}/api/v1/admin/analytics/stock-forecast?days=14&event_mode=pra_idul_fitri`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    assert.equal(legacyRes.status, 200);
    assert.match(recordedUrls[1].url, /event_mode=pra_idul_fitri/);

    stubStatus = 503;
    const downRes = await fetch(`${baseUrl}/api/v1/admin/analytics/stock-forecast?days=7`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const downJson = await downRes.json();
    assert.equal(downRes.status, 503);
    assert.equal(downJson.error.code, 'AI_SERVICE_UNAVAILABLE');
  } finally {
    env.aiServiceUrl = originalAiUrl;
    await new Promise((resolve) => stubServer.close(resolve));
  }
});

