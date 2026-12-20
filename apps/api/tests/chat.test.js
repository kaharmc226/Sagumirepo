import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import { after, before, test } from 'node:test';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { COMPLAINT_ESCALATION_ANSWER } from '../src/controllers/chat.controller.js';
import { resetWarmupState } from '../src/services/aiClient.js';
import { supabase } from '../src/config/supabase.js';

let apiServer;
let apiBaseUrl;
let stubAiServer;
let stubAiBaseUrl;
let originalAiServiceUrl;

const createdSessions = [];

// Configurable stub behavior per test
let stubHandler = async () => ({ status: 200, body: {} });
const recordedCalls = [];

function newSessionId(label) {
  const sid = `qa-ai06-${label}-${randomBytes(4).toString('hex')}`;
  createdSessions.push(sid);
  return sid;
}

before(async () => {
  originalAiServiceUrl = env.aiServiceUrl;

  await new Promise((resolve) => {
    stubAiServer = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      const rawBody = Buffer.concat(chunks).toString('utf-8');
      const parsedBody = rawBody ? JSON.parse(rawBody) : null;
      recordedCalls.push({ url: req.url, method: req.method, body: parsedBody });

      try {
        const result = await stubHandler(req.url, parsedBody);
        res.writeHead(result.status || 200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result.body));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ detail: err.message }));
      }
    });

    stubAiServer.listen(0, '127.0.0.1', () => {
      const address = stubAiServer.address();
      stubAiBaseUrl = `http://127.0.0.1:${address.port}`;
      env.aiServiceUrl = stubAiBaseUrl;
      resolve();
    });
  });

  await new Promise((resolve) => {
    apiServer = app.listen(0, '127.0.0.1', () => {
      const address = apiServer.address();
      apiBaseUrl = `http://127.0.0.1:${address.port}`;
      resolve();
    });
  });
});

after(async () => {
  env.aiServiceUrl = originalAiServiceUrl;

  if (apiServer) {
    await new Promise((resolve) => apiServer.close(resolve));
  }
  if (stubAiServer) {
    await new Promise((resolve) => stubAiServer.close(resolve));
  }
  if (createdSessions.length > 0) {
    await supabase.from('chat_messages').delete().in('session_id', createdSessions);
  }
});

test('1. POST /api/v1/chat rejects invalid payloads with 400 VALIDATION_ERROR', async () => {
  const invalidPayloads = [
    { session_id: 'valid-session-1', message: '' },
    { session_id: 'valid-session-1', message: '   ' },
    { session_id: 'bad id!', message: 'Halo' },
    { session_id: 'ab', message: 'Halo' },
  ];

  for (const payload of invalidPayloads) {
    const res = await fetch(`${apiBaseUrl}/api/v1/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    assert.equal(res.status, 400);
    assert.equal(json.success, false);
    assert.equal(json.error.code, 'VALIDATION_ERROR');
  }
});

test('2. POST /api/v1/chat routes tanya_produk through FastAPI and saves turns to chat_messages', async () => {
  const sid = newSessionId('tanya');
  recordedCalls.length = 0;

  stubHandler = async (url) => {
    if (url === '/classify-intent') {
      return { status: 200, body: { intent: 'tanya_produk', confidence: 0.92 } };
    }
    if (url === '/chat') {
      return {
        status: 200,
        body: {
          answer: 'Keripik Sagu Pedas harganya Rp16.000 per bungkus kak.',
          sources: ['product:keripik-sagu-pedas'],
        },
      };
    }
    return { status: 404, body: {} };
  };

  const res = await fetch(`${apiBaseUrl}/api/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sid, message: 'Yang pedas harganya berapa?' }),
  });
  const json = await res.json();

  assert.equal(res.status, 200);
  assert.equal(json.success, true);
  assert.deepEqual(json.data, {
    answer: 'Keripik Sagu Pedas harganya Rp16.000 per bungkus kak.',
    intent: 'tanya_produk',
    sources: ['product:keripik-sagu-pedas'],
  });

  assert.equal(recordedCalls.length, 2);
  assert.equal(recordedCalls[0].url, '/classify-intent');
  assert.equal(recordedCalls[1].url, '/chat');
  assert.deepEqual(recordedCalls[1].body.history, []);

  const { data: rows, error } = await supabase
    .from('chat_messages')
    .select('role, message, intent, sources, created_at')
    .eq('session_id', sid)
    .order('created_at', { ascending: true });

  assert.equal(error, null);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].role, 'user');
  assert.equal(rows[0].message, 'Yang pedas harganya berapa?');
  assert.equal(rows[0].intent, 'tanya_produk');
  assert.equal(rows[1].role, 'assistant');
  assert.equal(rows[1].message, 'Keripik Sagu Pedas harganya Rp16.000 per bungkus kak.');
  assert.deepEqual(rows[1].sources, ['product:keripik-sagu-pedas']);
});

test('3. POST /api/v1/chat sends only latest 6 messages ordered oldest->newest to /chat', async () => {
  const sid = newSessionId('history');
  recordedCalls.length = 0;

  const baseTime = Date.UTC(2026, 0, 1, 0, 0, 0);
  const seedRows = [
    { role: 'user', message: 'Turn 1 user' },
    { role: 'assistant', message: 'Turn 1 assistant' },
    { role: 'user', message: 'Turn 2 user' },
    { role: 'assistant', message: 'Turn 2 assistant' },
    { role: 'user', message: 'Turn 3 user' },
    { role: 'assistant', message: 'Turn 3 assistant' },
    { role: 'user', message: 'Turn 4 user' },
    { role: 'assistant', message: 'Turn 4 assistant' },
  ].map((row, idx) => ({
    session_id: sid,
    role: row.role,
    message: row.message,
    intent: 'tanya_produk',
    sources: [],
    created_at: new Date(baseTime + idx * 1000).toISOString(),
  }));

  const { error: seedError } = await supabase.from('chat_messages').insert(seedRows);
  assert.equal(seedError, null);

  stubHandler = async (url) => {
    if (url === '/classify-intent') {
      return { status: 200, body: { intent: 'tanya_produk', confidence: 0.88 } };
    }
    return {
      status: 200,
      body: { answer: 'Tentu kak!', sources: ['faq:cara-pesan'] },
    };
  };

  const res = await fetch(`${apiBaseUrl}/api/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sid, message: 'Turn 5 user' }),
  });
  assert.equal(res.status, 200);

  const chatCall = recordedCalls.find((c) => c.url === '/chat');
  assert.ok(chatCall, 'Expected /chat to be called');
  assert.deepEqual(chatCall.body.history, [
    { role: 'user', content: 'Turn 2 user' },
    { role: 'assistant', content: 'Turn 2 assistant' },
    { role: 'user', content: 'Turn 3 user' },
    { role: 'assistant', content: 'Turn 3 assistant' },
    { role: 'user', content: 'Turn 4 user' },
    { role: 'assistant', content: 'Turn 4 assistant' },
  ]);
});

test('4. POST /api/v1/chat shortcuts high-confidence keluhan without calling /chat', async () => {
  const sid = newSessionId('keluhan');
  recordedCalls.length = 0;

  stubHandler = async (url) => {
    if (url === '/classify-intent') {
      return { status: 200, body: { intent: 'keluhan', confidence: 0.85 } };
    }
    throw new Error(`Unexpected call to ${url}`);
  };

  const res = await fetch(`${apiBaseUrl}/api/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sid, message: 'Paket saya rusak waktu diterima' }),
  });
  const json = await res.json();

  assert.equal(res.status, 200);
  assert.equal(json.success, true);
  assert.deepEqual(json.data, {
    answer: COMPLAINT_ESCALATION_ANSWER,
    intent: 'keluhan',
    sources: [],
  });

  const chatCalls = recordedCalls.filter((c) => c.url === '/chat');
  assert.equal(chatCalls.length, 0);

  const { data: rows } = await supabase
    .from('chat_messages')
    .select('role, message, intent, sources')
    .eq('session_id', sid)
    .order('created_at', { ascending: true });

  assert.equal(rows.length, 2);
  assert.equal(rows[1].message, COMPLAINT_ESCALATION_ANSWER);
  assert.deepEqual(rows[1].sources, []);
});

test('5. POST /api/v1/chat calls /chat when keluhan confidence is below threshold (0.45)', async () => {
  const sid = newSessionId('lowconf');
  recordedCalls.length = 0;

  stubHandler = async (url) => {
    if (url === '/classify-intent') {
      return { status: 200, body: { intent: 'keluhan', confidence: 0.45 } };
    }
    return {
      status: 200,
      body: { answer: 'Ada yang bisa dibantu kak?', sources: ['faq:komplain-produk'] },
    };
  };

  const res = await fetch(`${apiBaseUrl}/api/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sid, message: 'Apakah aman dikirim jauh?' }),
  });
  const json = await res.json();

  assert.equal(res.status, 200);
  assert.equal(json.data.answer, 'Ada yang bisa dibantu kak?');
  assert.equal(recordedCalls.filter((c) => c.url === '/chat').length, 1);
});

test('6. POST /api/v1/chat returns 503 AI_SERVICE_UNAVAILABLE on upstream error/unreachable and skips DB insert', async () => {
  const sid = newSessionId('down');

  stubHandler = async () => ({
    status: 503,
    body: { detail: { code: 'AI_SERVICE_UNAVAILABLE', message: 'Gemini down' } },
  });

  const res503 = await fetch(`${apiBaseUrl}/api/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sid, message: 'Halo Sagumi' }),
  });
  const json503 = await res503.json();
  assert.equal(res503.status, 503);
  assert.equal(json503.success, false);
  assert.equal(json503.error.code, 'AI_SERVICE_UNAVAILABLE');

  // Also test unreachable AI port
  env.aiServiceUrl = 'http://127.0.0.1:1';
  try {
    const resDown = await fetch(`${apiBaseUrl}/api/v1/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sid, message: 'Halo Sagumi lagi' }),
    });
    const jsonDown = await resDown.json();
    assert.equal(resDown.status, 503);
    assert.equal(jsonDown.success, false);
    assert.equal(jsonDown.error.code, 'AI_SERVICE_UNAVAILABLE');
  } finally {
    env.aiServiceUrl = stubAiBaseUrl;
  }

  const { data: rows } = await supabase
    .from('chat_messages')
    .select('id')
    .eq('session_id', sid);
  assert.equal(rows.length, 0);
});

test('7. POST /api/v1/chat truncates history item content to 2000 chars', async () => {
  const sid = newSessionId('truncate');
  recordedCalls.length = 0;

  const longMessage = 'A'.repeat(2500);
  const { error: seedError } = await supabase.from('chat_messages').insert([
    {
      session_id: sid,
      role: 'assistant',
      message: longMessage,
      intent: 'tanya_produk',
      sources: [],
      created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, 0)).toISOString(),
    },
  ]);
  assert.equal(seedError, null);

  stubHandler = async (url) => {
    if (url === '/classify-intent') {
      return { status: 200, body: { intent: 'tanya_produk', confidence: 0.9 } };
    }
    return {
      status: 200,
      body: { answer: 'Siap kak!', sources: [] },
    };
  };

  const res = await fetch(`${apiBaseUrl}/api/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sid, message: 'Lanjut kak' }),
  });
  assert.equal(res.status, 200);

  const chatCall = recordedCalls.find((c) => c.url === '/chat');
  assert.ok(chatCall, 'Expected /chat to be called');
  assert.equal(chatCall.body.history.length, 1);
  assert.equal(chatCall.body.history[0].content.length, 2000);
  assert.equal(chatCall.body.history[0].content, 'A'.repeat(2000));
});

test('8. GET /api/v1/chat/warmup returns ready when FastAPI /health succeeds and uses 60s cooldown cache', async () => {
  resetWarmupState();
  recordedCalls.length = 0;

  stubHandler = async (url) => {
    if (url === '/health') {
      return { status: 200, body: { status: 'ok', models: { intent_classifier: 'loaded' } } };
    }
    return { status: 404, body: {} };
  };

  const res1 = await fetch(`${apiBaseUrl}/api/v1/chat/warmup`);
  const json1 = await res1.json();
  assert.equal(res1.status, 200);
  assert.deepEqual(json1, { success: true, data: { ai_status: 'ready' } });

  const res2 = await fetch(`${apiBaseUrl}/api/v1/chat/warmup`);
  const json2 = await res2.json();
  assert.equal(res2.status, 200);
  assert.deepEqual(json2, { success: true, data: { ai_status: 'ready' } });

  const healthCalls = recordedCalls.filter((c) => c.url === '/health');
  assert.equal(healthCalls.length, 1);
});

test('9. GET /api/v1/chat/warmup returns 200 warming when FastAPI /health fails or is unreachable', async () => {
  resetWarmupState();
  recordedCalls.length = 0;

  stubHandler = async () => ({ status: 503, body: { status: 'booting' } });

  const res503 = await fetch(`${apiBaseUrl}/api/v1/chat/warmup`);
  const json503 = await res503.json();
  assert.equal(res503.status, 200);
  assert.deepEqual(json503, { success: true, data: { ai_status: 'warming' } });

  resetWarmupState();
  env.aiServiceUrl = 'http://127.0.0.1:1';
  try {
    const resDown = await fetch(`${apiBaseUrl}/api/v1/chat/warmup`);
    const jsonDown = await resDown.json();
    assert.equal(resDown.status, 200);
    assert.deepEqual(jsonDown, { success: true, data: { ai_status: 'warming' } });
  } finally {
    env.aiServiceUrl = stubAiBaseUrl;
  }
});

test('10. GET /api/v1/chat/warmup coalesces concurrent requests into a single /health call', async () => {
  resetWarmupState();
  recordedCalls.length = 0;

  stubHandler = async (url) => {
    if (url === '/health') {
      await new Promise((resolve) => setTimeout(resolve, 100));
      return { status: 200, body: { status: 'ok' } };
    }
    return { status: 404, body: {} };
  };

  const responses = await Promise.all([
    fetch(`${apiBaseUrl}/api/v1/chat/warmup`).then((r) => r.json()),
    fetch(`${apiBaseUrl}/api/v1/chat/warmup`).then((r) => r.json()),
    fetch(`${apiBaseUrl}/api/v1/chat/warmup`).then((r) => r.json()),
  ]);

  for (const json of responses) {
    assert.deepEqual(json, { success: true, data: { ai_status: 'ready' } });
  }

  const healthCalls = recordedCalls.filter((c) => c.url === '/health');
  assert.equal(healthCalls.length, 1);
});

