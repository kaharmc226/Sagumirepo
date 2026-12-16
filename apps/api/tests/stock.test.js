import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deductProductStocks, restoreProductStocks } from '../src/utils/stock.js';
import {
  createAdminProductSchema,
  updateAdminProductSchema,
} from '../src/validators/adminProducts.validator.js';

test('1. Admin product schemas accept stock null, 0, and positive integers while rejecting negatives', () => {
  for (const stock of [null, 0, 25]) {
    const createRes = createAdminProductSchema.validate({
      name: 'Biskuit Sagu Cokelat',
      price: 17000,
      stock,
    });
    assert.equal(createRes.error, undefined);
    assert.equal(createRes.value.stock, stock);

    const updateRes = updateAdminProductSchema.validate({ stock });
    assert.equal(updateRes.error, undefined);
    assert.equal(updateRes.value.stock, stock);
  }

  const badCreate = createAdminProductSchema.validate({
    name: 'Biskuit Sagu Cokelat',
    price: 17000,
    stock: -1,
  });
  assert.ok(badCreate.error);

  const badUpdate = updateAdminProductSchema.validate({ stock: -5 });
  assert.ok(badUpdate.error);
});

test('2. deductProductStocks skips made-to-order (stock: null) products and deducts numeric-stock products', async () => {
  const updates = [];

  const mockSupabase = {
    from(table) {
      assert.equal(table, 'products');
      return {
        update(payload) {
          updates.push({ payload });
          return {
            eq(col, val) {
              assert.equal(col, 'id');
              updates[updates.length - 1].id = val;
              return {
                eq() {
                  return {
                    eq() {
                      return {
                        gte() {
                          return {
                            select() {
                              return {
                                async maybeSingle() {
                                  return { data: { id: val, stock: payload.stock }, error: null };
                                },
                              };
                            },
                          };
                        },
                      };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };

  const productIds = ['prod-unlimited', 'prod-limited'];
  const qtyByProductId = new Map([
    ['prod-unlimited', 150],
    ['prod-limited', 3],
  ]);
  const productMap = new Map([
    ['prod-unlimited', { id: 'prod-unlimited', name: 'Chips Sagu', stock: null, is_available: true }],
    ['prod-limited', { id: 'prod-limited', name: 'Teng-Teng', stock: 10, is_available: true }],
  ]);

  const deducted = await deductProductStocks(
    productIds,
    qtyByProductId,
    productMap,
    mockSupabase,
  );

  assert.equal(updates.length, 1);
  assert.equal(updates[0].id, 'prod-limited');
  assert.equal(updates[0].payload.stock, 7);
  assert.deepEqual(deducted, [{ productId: 'prod-limited', qty: 3 }]);
});

test('3. restoreProductStocks skips made-to-order (stock: null) products and restores numeric-stock products', async () => {
  const dbState = new Map([
    ['prod-unlimited', { id: 'prod-unlimited', stock: null }],
    ['prod-limited', { id: 'prod-limited', stock: 7 }],
  ]);
  const updateCalls = [];

  const mockSupabase = {
    from(table) {
      assert.equal(table, 'products');
      return {
        select() {
          return {
            eq(_col, id) {
              return {
                async maybeSingle() {
                  return { data: dbState.get(id) || null, error: null };
                },
              };
            },
          };
        },
        update(payload) {
          return {
            eq(_col, id) {
              return {
                eq(_col2, expectedStock) {
                  return {
                    select() {
                      return {
                        async maybeSingle() {
                          const current = dbState.get(id);
                          if (!current || current.stock !== expectedStock) {
                            return { data: null, error: null };
                          }
                          updateCalls.push({ id, stock: payload.stock });
                          dbState.set(id, { id, stock: payload.stock });
                          return { data: { id }, error: null };
                        },
                      };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };

  await restoreProductStocks(
    [
      { productId: 'prod-unlimited', qty: 100 },
      { productId: 'prod-limited', qty: 3 },
    ],
    mockSupabase,
  );

  assert.deepEqual(updateCalls, [{ id: 'prod-limited', stock: 10 }]);
  assert.equal(dbState.get('prod-unlimited').stock, null);
  assert.equal(dbState.get('prod-limited').stock, 10);
});

