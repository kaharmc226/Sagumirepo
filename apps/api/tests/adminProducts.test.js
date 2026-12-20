import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { supabase } from '../src/config/supabase.js';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';

let server;
let baseUrl;
let suffix;
let testOwner;
let ownerToken;
let uploadedProofPath;
const uploadedProductImagePaths = [];
const createdProductIds = [];
const createdOrderIds = [];

let primaryProduct;
let standaloneProduct;

before(async () => {
  suffix = randomBytes(4).toString('hex').toLowerCase();
  const testEmail = `qa-products-${suffix}@sagumi.test`;
  const passwordHash = await bcrypt.hash('QaProducts123!', 10);

  const { data: owner, error: ownerErr } = await supabase
    .from('owner_users')
    .insert({
      email: testEmail,
      password_hash: passwordHash,
      name: 'QA Owner Products',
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

  uploadedProofPath = `proofs/qa-products-${suffix}.png`;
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

  server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }

  if (createdOrderIds.length > 0) {
    await supabase.from('orders').delete().in('id', createdOrderIds);
  }
  await supabase.from('orders').delete().eq('customer_name', 'Pembeli Sukses QA');
  if (createdProductIds.length > 0) {
    await supabase.from('products').delete().in('id', createdProductIds);
  }
  if (testOwner?.id) {
    await supabase.from('owner_users').delete().eq('id', testOwner.id);
  }
  if (uploadedProofPath) {
    await supabase.storage.from(env.supabaseStorageBucket).remove([uploadedProofPath]);
  }
  if (uploadedProductImagePaths.length > 0) {
    await supabase.storage
      .from(env.supabaseProductImagesBucket)
      .remove(uploadedProductImagePaths);
  }
});

test('1. Unauthenticated requests to admin products endpoints return 401 UNAUTHORIZED', async () => {
  const fakeId = randomUUID();
  const endpoints = [
    { method: 'GET', path: '/api/v1/admin/products' },
    { method: 'POST', path: '/api/v1/admin/products/upload-image' },
    { method: 'POST', path: '/api/v1/admin/products', body: { name: 'Tes', price: 10000 } },
    { method: 'PATCH', path: `/api/v1/admin/products/${fakeId}`, body: { stock: 5 } },
    { method: 'DELETE', path: `/api/v1/admin/products/${fakeId}` },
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

test('2. POST /api/v1/admin/products creates product with auto-slug and rejects duplicate slug with 400', async () => {
  const createRes = await fetch(`${baseUrl}/api/v1/admin/products`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: `Keripik QA ${suffix.toUpperCase()}`,
      description: 'Varian uji coba stok',
      price: 22000,
      stock: 5,
      is_available: true,
    }),
  });
  const createJson = await createRes.json();

  assert.equal(createRes.status, 201);
  assert.equal(createJson.success, true);
  assert.equal(createJson.data.slug, `keripik-qa-${suffix}`);
  assert.equal(createJson.data.stock, 5);
  assert.equal(createJson.data.is_available, true);
  primaryProduct = createJson.data;
  createdProductIds.push(primaryProduct.id);

  const dupRes = await fetch(`${baseUrl}/api/v1/admin/products`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: 'Keripik Duplikat',
      slug: primaryProduct.slug,
      price: 20000,
      stock: 10,
    }),
  });
  const dupJson = await dupRes.json();

  assert.equal(dupRes.status, 400);
  assert.equal(dupJson.success, false);
  assert.equal(dupJson.error.code, 'VALIDATION_ERROR');
});

test('3. GET /api/v1/admin/products and public GET /api/v1/products expose stock field', async () => {
  const adminRes = await fetch(`${baseUrl}/api/v1/admin/products`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const adminJson = await adminRes.json();
  assert.equal(adminRes.status, 200);
  const foundAdmin = adminJson.data.find((p) => p.id === primaryProduct.id);
  assert.ok(foundAdmin);
  assert.equal(foundAdmin.stock, 5);

  const publicRes = await fetch(`${baseUrl}/api/v1/products`);
  const publicJson = await publicRes.json();
  assert.equal(publicRes.status, 200);
  const foundPublic = publicJson.data.find((p) => p.id === primaryProduct.id);
  assert.ok(foundPublic);
  assert.equal(foundPublic.stock, 5);

  const slugRes = await fetch(`${baseUrl}/api/v1/products/${primaryProduct.slug}`);
  const slugJson = await slugRes.json();
  assert.equal(slugRes.status, 200);
  assert.equal(slugJson.data.stock, 5);
});

test('4. PATCH /api/v1/admin/products/:id updates price/stock/availability and returns 404 for unknown id', async () => {
  const patchRes = await fetch(`${baseUrl}/api/v1/admin/products/${primaryProduct.id}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      price: 24000,
      stock: 4,
      is_available: false,
    }),
  });
  const patchJson = await patchRes.json();
  assert.equal(patchRes.status, 200);
  assert.equal(patchJson.data.price, 24000);
  assert.equal(patchJson.data.stock, 4);
  assert.equal(patchJson.data.is_available, false);

  const notFoundRes = await fetch(`${baseUrl}/api/v1/admin/products/${randomUUID()}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ stock: 10 }),
  });
  const notFoundJson = await notFoundRes.json();
  assert.equal(notFoundRes.status, 404);
  assert.equal(notFoundJson.error.code, 'PRODUCT_NOT_FOUND');
});

test('5. POST /api/v1/orders rejects unavailable or insufficient-stock items without changing stock', async () => {
  const unavailableRes = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customer_name: 'Pembeli QA',
      customer_phone: '081234567890',
      address: 'Jl. Uji Coba No. 1, Palembang',
      payment_proof_url: uploadedProofPath,
      items: [{ product_id: primaryProduct.id, qty: 1 }],
    }),
  });
  assert.equal(unavailableRes.status, 400);

  await fetch(`${baseUrl}/api/v1/admin/products/${primaryProduct.id}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ is_available: true, stock: 3 }),
  });

  const exceedRes = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customer_name: 'Pembeli QA',
      customer_phone: '081234567890',
      address: 'Jl. Uji Coba No. 1, Palembang',
      payment_proof_url: uploadedProofPath,
      items: [{ product_id: primaryProduct.id, qty: 4 }],
    }),
  });
  const exceedJson = await exceedRes.json();
  assert.equal(exceedRes.status, 400);
  assert.equal(exceedJson.error.code, 'VALIDATION_ERROR');

  const checkRes = await fetch(`${baseUrl}/api/v1/products/${primaryProduct.slug}`);
  const checkJson = await checkRes.json();
  assert.equal(checkJson.data.stock, 3);
});

test('6. POST /api/v1/orders deducts stock and DIBATALKAN status transition restores stock', async () => {
  const orderRes = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customer_name: 'Pembeli Sukses QA',
      customer_phone: '081298765432',
      address: 'Jl. Merdeka No. 99, Palembang',
      payment_proof_url: uploadedProofPath,
      items: [{ product_id: primaryProduct.id, qty: 2 }],
    }),
  });
  const orderJson = await orderRes.json();
  assert.equal(orderRes.status, 201);
  assert.equal(orderJson.success, true);
  assert.ok(orderJson.data.reference_code);

  const { data: createdOrderRow, error: fetchOrderErr } = await supabase
    .from('orders')
    .select('id')
    .eq('reference_code', orderJson.data.reference_code)
    .single();
  assert.equal(fetchOrderErr, null);
  createdOrderIds.push(createdOrderRow.id);

  const afterOrderRes = await fetch(`${baseUrl}/api/v1/products/${primaryProduct.slug}`);
  const afterOrderJson = await afterOrderRes.json();
  assert.equal(afterOrderJson.data.stock, 1);

  const cancelRes = await fetch(
    `${baseUrl}/api/v1/admin/orders/${createdOrderRow.id}/status`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        status: 'DIBATALKAN',
        note: 'Pembatalan QA untuk uji pengembalian stok',
      }),
    },
  );
  const cancelJson = await cancelRes.json();
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelJson.data.status, 'DIBATALKAN');

  const afterCancelRes = await fetch(`${baseUrl}/api/v1/products/${primaryProduct.slug}`);
  const afterCancelJson = await afterCancelRes.json();
  assert.equal(afterCancelJson.data.stock, 3);
});

test('7. DELETE /api/v1/admin/products/:id hard-deletes unused product and soft-deactivates ordered product', async () => {
  const createUnusedRes = await fetch(`${baseUrl}/api/v1/admin/products`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: `Produk Hapus ${suffix}`,
      price: 15000,
      stock: 10,
    }),
  });
  const createUnusedJson = await createUnusedRes.json();
  assert.equal(createUnusedRes.status, 201);
  standaloneProduct = createUnusedJson.data;
  createdProductIds.push(standaloneProduct.id);

  const hardDeleteRes = await fetch(
    `${baseUrl}/api/v1/admin/products/${standaloneProduct.id}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerToken}` },
    },
  );
  const hardDeleteJson = await hardDeleteRes.json();
  assert.equal(hardDeleteRes.status, 200);
  assert.equal(hardDeleteJson.data.action, 'deleted');

  const verifyDeletedRes = await fetch(`${baseUrl}/api/v1/products/${standaloneProduct.slug}`);
  assert.equal(verifyDeletedRes.status, 404);

  const softDeleteRes = await fetch(
    `${baseUrl}/api/v1/admin/products/${primaryProduct.id}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerToken}` },
    },
  );
  const softDeleteJson = await softDeleteRes.json();
  assert.equal(softDeleteRes.status, 200);
  assert.equal(softDeleteJson.data.action, 'deactivated');
  assert.equal(softDeleteJson.data.product.is_available, false);
  assert.equal(softDeleteJson.data.product.stock, 0);
});

test('8. POST /api/v1/admin/products/upload-image rejects invalid non-image content with 400 INVALID_FILE_TYPE', async () => {
  const formData = new FormData();
  const fakeFile = new Blob([Buffer.from('bukan gambar sama sekali')], { type: 'image/jpeg' });
  formData.append('file', fakeFile, 'fake.jpg');

  const res = await fetch(`${baseUrl}/api/v1/admin/products/upload-image`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerToken}` },
    body: formData,
  });
  const json = await res.json();

  assert.equal(res.status, 400);
  assert.equal(json.success, false);
  assert.equal(json.error.code, 'INVALID_FILE_TYPE');
});

test('9. POST /api/v1/admin/products/upload-image normalizes rectangular image to 800x800 WebP public URL and hard-delete cleans it up', async () => {
  const rectBuffer = await sharp({
    create: {
      width: 240,
      height: 120,
      channels: 3,
      background: { r: 194, g: 120, b: 48 },
    },
  })
    .png()
    .toBuffer();

  const formData = new FormData();
  formData.append('file', new Blob([rectBuffer], { type: 'image/png' }), 'rect-snack.png');

  const uploadRes = await fetch(`${baseUrl}/api/v1/admin/products/upload-image`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerToken}` },
    body: formData,
  });
  const uploadJson = await uploadRes.json();

  assert.equal(uploadRes.status, 201);
  assert.equal(uploadJson.success, true);
  assert.equal(uploadJson.data.width, 800);
  assert.equal(uploadJson.data.height, 800);
  assert.equal(uploadJson.data.format, 'webp');
  assert.ok(uploadJson.data.file_path.startsWith('products/'));
  assert.ok(uploadJson.data.image_url.startsWith(env.supabaseUrl.replace(/\/$/, '')));
  uploadedProductImagePaths.push(uploadJson.data.file_path);

  const publicFetchRes = await fetch(uploadJson.data.image_url);
  assert.equal(publicFetchRes.status, 200);
  const contentType = publicFetchRes.headers.get('content-type') || '';
  assert.ok(contentType.includes('image/webp'));

  const downloadedBuf = Buffer.from(await publicFetchRes.arrayBuffer());
  const downloadedMeta = await sharp(downloadedBuf).metadata();
  assert.equal(downloadedMeta.width, 800);
  assert.equal(downloadedMeta.height, 800);
  assert.equal(downloadedMeta.format, 'webp');

  const createRes = await fetch(`${baseUrl}/api/v1/admin/products`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: `Produk Foto ${suffix}`,
      price: 19000,
      stock: 10,
      image_url: uploadJson.data.image_url,
    }),
  });
  const createJson = await createRes.json();
  assert.equal(createRes.status, 201);
  assert.equal(createJson.data.image_url, uploadJson.data.image_url);
  createdProductIds.push(createJson.data.id);

  const deleteRes = await fetch(`${baseUrl}/api/v1/admin/products/${createJson.data.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const deleteJson = await deleteRes.json();
  assert.equal(deleteRes.status, 200);
  assert.equal(deleteJson.data.action, 'deleted');

  const { data: leftoverData, error: leftoverError } = await supabase.storage
    .from(env.supabaseProductImagesBucket)
    .download(uploadJson.data.file_path);
  assert.equal(leftoverData, null);
  assert.ok(leftoverError);
});
