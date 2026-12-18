import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createApiFailoverController,
  isApiFailoverEligible,
  resolveApiTargets,
} from '../src/lib/apiFailover.js';

const PRIMARY_URL = 'https://sagumi-api.vercel.app/api/v1';
const FALLBACK_URL = 'https://sagumi-api-staging.onrender.com/api/v1';

test('1. resolveApiTargets normalizes trailing slashes and ignores identical fallback', () => {
  assert.deepEqual(
    resolveApiTargets({
      primaryBaseUrl: `${PRIMARY_URL}///`,
      fallbackBaseUrl: ` ${FALLBACK_URL}/ `,
    }),
    {
      primaryBaseUrl: PRIMARY_URL,
      fallbackBaseUrl: FALLBACK_URL,
    },
  );

  assert.deepEqual(
    resolveApiTargets({
      primaryBaseUrl: `${PRIMARY_URL}/`,
      fallbackBaseUrl: PRIMARY_URL,
    }),
    {
      primaryBaseUrl: PRIMARY_URL,
      fallbackBaseUrl: '',
    },
  );
});

test('2. Network errors and unstructured 502/503 trigger failover with upgraded fallback timeout', () => {
  const controller = createApiFailoverController({
    primaryBaseUrl: PRIMARY_URL,
    fallbackBaseUrl: FALLBACK_URL,
    primaryTimeoutMs: 12000,
    fallbackTimeoutMs: 45000,
  });

  const productsCfg = controller.prepareRequestConfig({
    method: 'get',
    url: '/products',
    timeout: 45000,
  });
  assert.equal(productsCfg.baseURL, PRIMARY_URL);
  assert.equal(productsCfg.timeout, 12000);

  const retryProducts = controller.buildFallbackRetryConfig({
    code: 'ERR_NETWORK',
    config: productsCfg,
  });
  assert.ok(retryProducts);
  assert.equal(retryProducts.baseURL, FALLBACK_URL);
  assert.equal(retryProducts.timeout, 45000);
  assert.equal(retryProducts._usedFallback, true);

  const chatCfg = controller.prepareRequestConfig({
    method: 'post',
    url: '/chat',
    timeout: 55000,
  });
  assert.equal(chatCfg.timeout, 55000);

  const retryChat = controller.buildFallbackRetryConfig({
    response: { status: 502, data: 'Bad Gateway' },
    config: chatCfg,
  });
  assert.ok(retryChat);
  assert.equal(retryChat.baseURL, FALLBACK_URL);
  assert.equal(retryChat.timeout, 55000);
  assert.equal(retryChat._usedFallback, true);
});

test('3. 4xx and structured Express 5xx errors do NOT trigger failover', () => {
  for (const status of [400, 401, 404, 413, 429]) {
    assert.equal(
      isApiFailoverEligible(
        {
          response: { status, data: { success: false, error: { code: 'CLIENT_ERR' } } },
          config: { method: 'get', url: '/products' },
        },
        { method: 'get', url: '/products' },
      ),
      false,
    );
  }

  for (const code of ['AI_SERVICE_UNAVAILABLE', 'INTERNAL_ERROR']) {
    assert.equal(
      isApiFailoverEligible(
        {
          response: { status: 503, data: { success: false, error: { code, message: 'err' } } },
          config: { method: 'post', url: '/chat' },
        },
        { method: 'post', url: '/chat' },
      ),
      false,
    );
  }
});

test('4. Non-idempotent POST /orders and /admin/products skip timeout failover but allow pre-execution 502/network failover', () => {
  for (const url of ['/orders', '/admin/products']) {
    assert.equal(
      isApiFailoverEligible(
        { code: 'ECONNABORTED', config: { method: 'post', url } },
        { method: 'post', url },
      ),
      false,
    );
    assert.equal(
      isApiFailoverEligible(
        { response: { status: 504, data: '' }, config: { method: 'post', url } },
        { method: 'post', url },
      ),
      false,
    );
    assert.equal(
      isApiFailoverEligible(
        { code: 'ERR_NETWORK', config: { method: 'post', url } },
        { method: 'post', url },
      ),
      true,
    );
    assert.equal(
      isApiFailoverEligible(
        { response: { status: 502, data: 'Bad Gateway' }, config: { method: 'post', url } },
        { method: 'post', url },
      ),
      true,
    );
  }
});

test('5. AI-backed endpoints keep long primary timeout while non-AI endpoints use primaryTimeoutMs', () => {
  const controller = createApiFailoverController({
    primaryBaseUrl: PRIMARY_URL,
    fallbackBaseUrl: FALLBACK_URL,
    primaryTimeoutMs: 12000,
    fallbackTimeoutMs: 45000,
  });

  const forecastCfg = controller.prepareRequestConfig({
    method: 'get',
    url: '/admin/analytics/stock-forecast',
    timeout: 45000,
  });
  assert.equal(forecastCfg.timeout, 45000);

  const warmupCfg = controller.prepareRequestConfig({
    method: 'get',
    url: '/chat/warmup',
    timeout: 12000,
  });
  assert.equal(warmupCfg.timeout, 12000);

  const trackCfg = controller.prepareRequestConfig({
    method: 'get',
    url: '/orders/track/SGM-20261218-ABCDEF12',
    timeout: 45000,
  });
  assert.equal(trackCfg.timeout, 12000);
});

test('6. Sticky fallback window routes subsequent requests to backup and recovers after expiry', () => {
  let fakeNow = 1_000_000;
  const controller = createApiFailoverController({
    primaryBaseUrl: PRIMARY_URL,
    fallbackBaseUrl: FALLBACK_URL,
    primaryTimeoutMs: 12000,
    fallbackTimeoutMs: 45000,
    stickyWindowMs: 120_000,
    now: () => fakeNow,
  });

  controller.markFallbackSucceeded();

  const stickyCfg = controller.prepareRequestConfig({
    method: 'get',
    url: '/products',
    timeout: 45000,
  });
  assert.equal(stickyCfg.baseURL, FALLBACK_URL);
  assert.equal(stickyCfg._usedFallback, true);
  assert.equal(stickyCfg.timeout, 45000);

  // Already on fallback -> never retry again
  assert.equal(
    controller.buildFallbackRetryConfig({ code: 'ERR_NETWORK', config: stickyCfg }),
    null,
  );

  // Advance clock past sticky window -> returns to primary
  fakeNow += 120_001;
  const recoveredCfg = controller.prepareRequestConfig({
    method: 'get',
    url: '/products',
    timeout: 45000,
  });
  assert.equal(recoveredCfg.baseURL, PRIMARY_URL);
  assert.equal(recoveredCfg._usedFallback, undefined);
  assert.equal(recoveredCfg.timeout, 12000);
});
