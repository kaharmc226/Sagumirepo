import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_RECENT_ORDERS,
  RECENT_ORDERS_KEY,
  clearRecentOrders,
  getRecentOrders,
  removeRecentOrder,
  saveRecentOrder,
} from '../src/lib/recentOrders.js';

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
  };
}

function createThrowingStorage() {
  return {
    getItem() {
      throw new Error('storage blocked');
    },
    setItem() {
      throw new Error('storage full');
    },
    removeItem() {
      throw new Error('storage blocked');
    },
  };
}

test('1. getRecentOrders handles empty, invalid, throwing storage, sanitizes, deduplicates, and caps at 5', () => {
  assert.deepEqual(getRecentOrders(createMemoryStorage()), []);
  assert.deepEqual(getRecentOrders(createMemoryStorage({ [RECENT_ORDERS_KEY]: '{bad-json' })), []);
  assert.deepEqual(getRecentOrders(createMemoryStorage({ [RECENT_ORDERS_KEY]: '"not-array"' })), []);
  assert.deepEqual(getRecentOrders(createThrowingStorage()), []);

  const messy = [
    '  sgm-1  ',
    '',
    null,
    42,
    'SGM-1',
    'sgm-2',
    'sgm-3',
    'sgm-4',
    'sgm-5',
    'sgm-6',
  ];
  const storage = createMemoryStorage({ [RECENT_ORDERS_KEY]: JSON.stringify(messy) });
  assert.deepEqual(getRecentOrders(storage), ['SGM-1', 'SGM-2', 'SGM-3', 'SGM-4', 'SGM-5']);
  assert.equal(getRecentOrders(storage).length, MAX_RECENT_ORDERS);
});

test('2. saveRecentOrder normalizes, moves duplicates to front, ignores empty input, and keeps latest 5', () => {
  const storage = createMemoryStorage();

  assert.deepEqual(saveRecentOrder('   ', storage), []);
  assert.deepEqual(saveRecentOrder('sgm-1', storage), ['SGM-1']);
  assert.deepEqual(saveRecentOrder('sgm-2', storage), ['SGM-2', 'SGM-1']);
  assert.deepEqual(saveRecentOrder('  SGM-1  ', storage), ['SGM-1', 'SGM-2']);

  saveRecentOrder('sgm-3', storage);
  saveRecentOrder('sgm-4', storage);
  saveRecentOrder('sgm-5', storage);
  const result = saveRecentOrder('sgm-6', storage);

  assert.deepEqual(result, ['SGM-6', 'SGM-5', 'SGM-4', 'SGM-3', 'SGM-1']);
  assert.deepEqual(getRecentOrders(storage), result);
});

test('3. removeRecentOrder removes matching code case-insensitively and deletes key when last item removed', () => {
  const storage = createMemoryStorage();
  saveRecentOrder('sgm-1', storage);
  saveRecentOrder('sgm-2', storage);

  assert.deepEqual(removeRecentOrder('  sgm-1 ', storage), ['SGM-2']);
  assert.equal(storage.store.has(RECENT_ORDERS_KEY), true);

  assert.deepEqual(removeRecentOrder('SGM-2', storage), []);
  assert.equal(storage.store.has(RECENT_ORDERS_KEY), false);
});

test('4. clearRecentOrders removes stored key and never throws on failing storage', () => {
  const storage = createMemoryStorage();
  saveRecentOrder('sgm-1', storage);
  saveRecentOrder('sgm-2', storage);

  assert.deepEqual(clearRecentOrders(storage), []);
  assert.equal(storage.store.has(RECENT_ORDERS_KEY), false);
  assert.deepEqual(clearRecentOrders(createThrowingStorage()), []);
});
