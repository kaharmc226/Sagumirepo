/**
 * k6 load test for the Sagumi AI serving API.
 *
 * Newman/Postman is a functional runner, not a load tester. This script covers
 * the throughput/latency side of the production checklist.
 *
 * Read-only by default:
 *   - GET  /health
 *   - POST /classify-intent
 *   - GET  /forecast/stock
 *
 * Chat is opt-in because it consumes Gemini quota:
 *   K6_ENABLE_CHAT=true npm run test:postman:load -- --load-chat
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const AI_BASE_URL = (__ENV.AI_BASE_URL || 'http://localhost:8000').replace(
  /\/+$/,
  '',
);
const API_KEY = __ENV.AI_INTERNAL_API_KEY || '';
const ENABLE_CHAT = String(__ENV.K6_ENABLE_CHAT || 'false') === 'true';

const VUS = Number(__ENV.K6_VUS || 10);
const DURATION = __ENV.K6_DURATION || '30s';
const CHAT_VUS = Number(__ENV.K6_CHAT_VUS || 1);
const CHAT_DURATION = __ENV.K6_CHAT_DURATION || '15s';

const healthLatency = new Trend('health_duration', true);
const intentLatency = new Trend('intent_duration', true);
const forecastLatency = new Trend('forecast_duration', true);
const chatLatency = new Trend('chat_duration', true);
const chatErrors = new Rate('chat_errors');

const headers = { 'Content-Type': 'application/json' };
if (API_KEY) headers['X-Internal-API-Key'] = API_KEY;

const INTENT_MESSAGES = [
  'Harga Biskuit Sagu Cokelat berapa kak?',
  'Ada varian rasa apa saja?',
  'Saya mau pesan 3 bungkus Biskuit Sagu Mete',
  'Cara order produk Sagumi gimana?',
  'Paket saya rusak dan hancur semua',
  'Pesanan saya belum sampai, sudah lama',
  'Halo kak',
  'Terima kasih infonya',
];

const FORECAST_HORIZONS = [1, 7, 14, 30];

const thresholds = {
  http_req_failed: ['rate<0.01'],
  'http_req_duration{endpoint:health}': ['p(95)<1000'],
  'http_req_duration{endpoint:intent}': ['p(95)<2500'],
  'http_req_duration{endpoint:forecast}': ['p(95)<2500'],
};

if (ENABLE_CHAT) {
  thresholds['http_req_duration{endpoint:chat}'] = ['p(95)<30000'];
  thresholds['chat_errors'] = ['rate<0.05'];
}

export const options = {
  scenarios: {
    health: {
      executor: 'constant-vus',
      vus: VUS,
      duration: DURATION,
      exec: 'healthScenario',
      tags: { endpoint: 'health' },
    },
    intent: {
      executor: 'constant-vus',
      vus: VUS,
      duration: DURATION,
      startTime: '1s',
      exec: 'intentScenario',
      tags: { endpoint: 'intent' },
    },
    forecast: {
      executor: 'constant-vus',
      vus: VUS,
      duration: DURATION,
      startTime: '2s',
      exec: 'forecastScenario',
      tags: { endpoint: 'forecast' },
    },
    ...(ENABLE_CHAT
      ? {
          chat: {
            executor: 'constant-vus',
            vus: CHAT_VUS,
            duration: CHAT_DURATION,
            startTime: '3s',
            exec: 'chatScenario',
            tags: { endpoint: 'chat' },
          },
        }
      : {}),
  },
  thresholds,
};

export function setup() {
  const response = http.get(`${AI_BASE_URL}/health`, {
    tags: { endpoint: 'health' },
  });

  if (response.status !== 200) {
    throw new Error(
      `FastAPI health returned HTTP ${response.status}. Is the AI service running at ${AI_BASE_URL}?`,
    );
  }

  const body = response.json();
  if (body.status !== 'ok') {
    throw new Error(
      `FastAPI is not ready: status=${body.status}, models=${JSON.stringify(body.models)}`,
    );
  }

  return { startedAt: new Date().toISOString() };
}

export function healthScenario() {
  const response = http.get(`${AI_BASE_URL}/health`, {
    tags: { endpoint: 'health' },
  });
  healthLatency.add(response.timings.duration);

  check(response, {
    'health: HTTP 200': (res) => res.status === 200,
    'health: status ok': (res) => {
      try {
        return res.json('status') === 'ok';
      } catch {
        return false;
      }
    },
  });

  sleep(0.2);
}

export function intentScenario() {
  const message =
    INTENT_MESSAGES[Math.floor(Math.random() * INTENT_MESSAGES.length)];
  const response = http.post(
    `${AI_BASE_URL}/classify-intent`,
    JSON.stringify({ text: message }),
    { headers, tags: { endpoint: 'intent' } },
  );
  intentLatency.add(response.timings.duration);

  check(response, {
    'intent: HTTP 200': (res) => res.status === 200,
    'intent: valid label': (res) => {
      try {
        return ['tanya_produk', 'pemesanan', 'keluhan', 'lain_lain'].includes(
          res.json('intent'),
        );
      } catch {
        return false;
      }
    },
  });

  sleep(0.2);
}

export function forecastScenario() {
  const days =
    FORECAST_HORIZONS[Math.floor(Math.random() * FORECAST_HORIZONS.length)];
  const response = http.get(
    `${AI_BASE_URL}/forecast/stock?days=${days}`,
    { headers, tags: { endpoint: 'forecast' } },
  );
  forecastLatency.add(response.timings.duration);

  check(response, {
    'forecast: HTTP 200': (res) => res.status === 200,
    'forecast: items present': (res) => {
      try {
        return Array.isArray(res.json('items')) && res.json('items').length > 0;
      } catch {
        return false;
      }
    },
  });

  sleep(0.2);
}

export function chatScenario() {
  const response = http.post(
    `${AI_BASE_URL}/chat`,
    JSON.stringify({
      message: 'Harga Biskuit Sagu Cokelat berapa kak?',
      intent: 'tanya_produk',
      history: [],
    }),
    { headers, tags: { endpoint: 'chat' }, timeout: '45s' },
  );

  chatLatency.add(response.timings.duration);
  chatErrors.add(response.status !== 200);

  check(response, {
    'chat: HTTP 200': (res) => res.status === 200,
    'chat: answer present': (res) => {
      try {
        return typeof res.json('answer') === 'string' && res.json('answer').length > 0;
      } catch {
        return false;
      }
    },
  });

  // Keep chat volume low: Gemini free tier and the Express rate limiter are
  // intentionally not treated as a throughput benchmark.
  sleep(2);
}

export function teardown(data) {
  console.log(
    `k6 finished. Started at ${data.startedAt}. Target: ${AI_BASE_URL}`,
  );
}
