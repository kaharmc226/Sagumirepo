import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import express from 'express';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';
import { MAX_FILE_SIZE_BYTES } from '../src/middleware/upload.js';
import { generateReferenceCode } from '../src/controllers/orders.controller.js';
import { getAiJson, postAiJson } from '../src/services/aiClient.js';

let server;
let baseUrl;

before(async () => {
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

test('1. Express sets Helmet security headers and hides x-powered-by', async () => {
  const res = await fetch(`${baseUrl}/api/v1/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('2. CORS allows configured origin and omits Access-Control-Allow-Origin for unknown origin', async () => {
  const allowedOrigin = env.corsOrigin
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .find(Boolean);

  const okRes = await fetch(`${baseUrl}/api/v1/health`, {
    headers: { Origin: allowedOrigin },
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get('access-control-allow-origin'), allowedOrigin);

  const blockedRes = await fetch(`${baseUrl}/api/v1/health`, {
    headers: { Origin: 'https://unauthorized.example.com' },
  });
  assert.equal(blockedRes.status, 200);
  assert.equal(blockedRes.headers.get('access-control-allow-origin'), null);
});

test('3. createRateLimiter returns 429 RATE_LIMITED when threshold is exceeded', async () => {
  const limitedApp = express();
  limitedApp.use(
    '/probe',
    createRateLimiter({
      windowMs: 60_000,
      max: 2,
      message: 'Rate limit probe exceeded',
    }),
  );
  limitedApp.post('/probe', (_req, res) => res.json({ ok: true }));

  let probeServer;
  await new Promise((resolve) => {
    probeServer = limitedApp.listen(0, '127.0.0.1', resolve);
  });

  try {
    const port = probeServer.address().port;
    const probeUrl = `http://127.0.0.1:${port}/probe`;

    const r1 = await fetch(probeUrl, { method: 'POST' });
    const r2 = await fetch(probeUrl, { method: 'POST' });
    const r3 = await fetch(probeUrl, { method: 'POST' });
    const json3 = await r3.json();

    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429);
    assert.equal(json3.success, false);
    assert.equal(json3.error.code, 'RATE_LIMITED');
    assert.equal(json3.error.message, 'Rate limit probe exceeded');
  } finally {
    await new Promise((resolve) => probeServer.close(resolve));
  }
});

test('4. POST /api/v1/chat applies chatRateLimiter headers', async () => {
  const res = await fetch(`${baseUrl}/api/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: 'ab', message: '' }),
  });
  assert.equal(res.status, 400);
  assert.equal(res.headers.get('ratelimit-limit'), String(env.chatRateLimitMax));
});

test('5. postAiJson forwards X-Internal-API-Key when configured', async () => {
  const originalKey = env.aiInternalApiKey;
  let capturedHeader = null;

  const stubAi = http.createServer((req, res) => {
    capturedHeader = req.headers['x-internal-api-key'] || null;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });

  await new Promise((resolve) => stubAi.listen(0, '127.0.0.1', resolve));
  try {
    const stubUrl = `http://127.0.0.1:${stubAi.address().port}`;
    env.aiInternalApiKey = 'secret-internal-key-test';
    const data = await postAiJson('/ping', { hello: 'world' }, { baseUrl: stubUrl });
    assert.deepEqual(data, { ok: true });
    assert.equal(capturedHeader, 'secret-internal-key-test');
  } finally {
    env.aiInternalApiKey = originalKey;
    await new Promise((resolve) => stubAi.close(resolve));
  }
});

test('6. AI client fails over to fallback on primary 502/network error for POST & GET', async () => {
  let fallbackCalls = 0;

  const badPrimary = http.createServer((_req, res) => {
    res.writeHead(502, { 'Content-Type': 'text/plain' });
    res.end('Bad Gateway');
  });
  const healthyFallback = http.createServer((req, res) => {
    fallbackCalls += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ via: 'fallback', url: req.url }));
  });

  await Promise.all([
    new Promise((resolve) => badPrimary.listen(0, '127.0.0.1', resolve)),
    new Promise((resolve) => healthyFallback.listen(0, '127.0.0.1', resolve)),
  ]);

  try {
    const primaryUrl = `http://127.0.0.1:${badPrimary.address().port}`;
    const fallbackUrl = `http://127.0.0.1:${healthyFallback.address().port}`;

    const postData = await postAiJson('/chat', { message: 'halo' }, { baseUrl: primaryUrl, fallbackBaseUrl: fallbackUrl });
    assert.equal(postData.via, 'fallback');

    const getData = await getAiJson('/forecast/stock', { days: 7 }, { baseUrl: primaryUrl, fallbackBaseUrl: fallbackUrl });
    assert.equal(getData.via, 'fallback');
    assert.equal(getData.url, '/forecast/stock?days=7');
    assert.equal(fallbackCalls, 2);
  } finally {
    await Promise.all([
      new Promise((resolve) => badPrimary.close(resolve)),
      new Promise((resolve) => healthyFallback.close(resolve)),
    ]);
  }
});

test('7. AI client fails over to fallback when primary times out', async () => {
  let fallbackCalls = 0;

  const slowPrimary = http.createServer((_req, _res) => {
    // Intentionally hang past primaryTimeoutMs
  });
  const healthyFallback = http.createServer((_req, res) => {
    fallbackCalls += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, recovered: true }));
  });

  await Promise.all([
    new Promise((resolve) => slowPrimary.listen(0, '127.0.0.1', resolve)),
    new Promise((resolve) => healthyFallback.listen(0, '127.0.0.1', resolve)),
  ]);

  try {
    const primaryUrl = `http://127.0.0.1:${slowPrimary.address().port}`;
    const fallbackUrl = `http://127.0.0.1:${healthyFallback.address().port}`;

    const data = await postAiJson(
      '/classify-intent',
      { text: 'mau pesan' },
      { baseUrl: primaryUrl, fallbackBaseUrl: fallbackUrl, primaryTimeoutMs: 100, fallbackTimeoutMs: 2000 },
    );
    assert.deepEqual(data, { ok: true, recovered: true });
    assert.equal(fallbackCalls, 1);
  } finally {
    slowPrimary.closeAllConnections?.();
    await Promise.all([
      new Promise((resolve) => slowPrimary.close(resolve)),
      new Promise((resolve) => healthyFallback.close(resolve)),
    ]);
  }
});

test('8. AI client does NOT fail over on FastAPI 503 AI_SERVICE_UNAVAILABLE (Gemini quota) or 422', async () => {
  let primaryMode = 'gemini_503';
  let fallbackCalls = 0;

  const primary = http.createServer((_req, res) => {
    if (primaryMode === 'gemini_503') {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ detail: { code: 'AI_SERVICE_UNAVAILABLE', message: 'Quota exceeded' } }));
      return;
    }
    res.writeHead(422, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ detail: 'Validation error' }));
  });
  const fallback = http.createServer((_req, res) => {
    fallbackCalls += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });

  await Promise.all([
    new Promise((resolve) => primary.listen(0, '127.0.0.1', resolve)),
    new Promise((resolve) => fallback.listen(0, '127.0.0.1', resolve)),
  ]);

  try {
    const primaryUrl = `http://127.0.0.1:${primary.address().port}`;
    const fallbackUrl = `http://127.0.0.1:${fallback.address().port}`;

    await assert.rejects(
      () => postAiJson('/chat', { message: 'halo' }, { baseUrl: primaryUrl, fallbackBaseUrl: fallbackUrl }),
      (err) => err.statusCode === 503 && err.code === 'AI_SERVICE_UNAVAILABLE',
    );

    primaryMode = 'client_422';
    await assert.rejects(
      () => postAiJson('/chat', { message: 'halo' }, { baseUrl: primaryUrl, fallbackBaseUrl: fallbackUrl }),
      (err) => err.statusCode === 503 && err.code === 'AI_SERVICE_UNAVAILABLE',
    );

    assert.equal(fallbackCalls, 0);
  } finally {
    await Promise.all([
      new Promise((resolve) => primary.close(resolve)),
      new Promise((resolve) => fallback.close(resolve)),
    ]);
  }
});

test('9. POST /api/v1/uploads/payment-proof applies uploadRateLimiter headers', async () => {
  const res = await fetch(`${baseUrl}/api/v1/uploads/payment-proof`, {
    method: 'POST',
  });
  assert.equal(res.status, 400);
  assert.equal(res.headers.get('ratelimit-limit'), String(env.uploadRateLimitMax));
});

test('10. GET /api/v1/orders/track/:referenceCode applies trackOrderRateLimiter headers', async () => {
  const res = await fetch(`${baseUrl}/api/v1/orders/track/%20`);
  assert.equal(res.status, 404);
  assert.equal(res.headers.get('ratelimit-limit'), String(env.trackRateLimitMax));
});

test('11. generateReferenceCode generates 8-hex-char daily codes with 32-bit entropy', () => {
  const codes = new Set();
  for (let i = 0; i < 20; i += 1) {
    const code = generateReferenceCode();
    assert.match(code, /^SGM-\d{8}-[0-9A-F]{8}$/);
    codes.add(code);
  }
  assert.equal(codes.size, 20);
});

test('12. Upload cap stays below Vercel 4.5 MB limit and health reports runtime', async () => {
  assert.equal(MAX_FILE_SIZE_BYTES, 4 * 1024 * 1024);
  assert.ok(MAX_FILE_SIZE_BYTES < 4.5 * 1024 * 1024);

  const res = await fetch(`${baseUrl}/api/v1/health`);
  const json = await res.json();
  assert.equal(res.status, 200);
  assert.equal(json.success, true);
  assert.equal(json.data.service, 'sagumi-api');
  assert.equal(typeof json.data.runtime, 'string');
  assert.ok(['vercel', 'render', 'node'].includes(json.data.runtime));
});

