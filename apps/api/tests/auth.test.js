import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { supabase } from '../src/config/supabase.js';

let server;
let baseUrl;
let testOwner;
let validToken;
const testPassword = 'QaTestPassword123!';

before(async () => {
  const randomSuffix = randomBytes(4).toString('hex');
  const testEmail = `qa-be07-${randomSuffix}@sagumi.test`;
  const passwordHash = await bcrypt.hash(testPassword, 10);

  const { data, error } = await supabase
    .from('owner_users')
    .insert({
      email: testEmail,
      password_hash: passwordHash,
      name: 'QA Owner BE-07',
    })
    .select('id, email, name')
    .single();

  if (error) {
    throw new Error(`Failed to create test owner user: ${error.message}`);
  }
  testOwner = data;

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
  if (testOwner?.id) {
    await supabase.from('owner_users').delete().eq('id', testOwner.id);
  }
});

test('1. POST /api/v1/auth/login rejects invalid payload with 400 VALIDATION_ERROR', async () => {
  const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'not-an-email', password: '' }),
  });
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
  assert.ok(Array.isArray(body.error.details) && body.error.details.length >= 2);
});

test('2. POST /api/v1/auth/login rejects unknown email with 401 UNAUTHORIZED', async () => {
  const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'unknown-owner@sagumi.test', password: testPassword }),
  });
  const body = await res.json();

  assert.equal(res.status, 401);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'UNAUTHORIZED');
});

test('3. POST /api/v1/auth/login rejects wrong password with 401 UNAUTHORIZED', async () => {
  const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testOwner.email, password: 'WrongPassword!' }),
  });
  const body = await res.json();

  assert.equal(res.status, 401);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'UNAUTHORIZED');
});

test('4. POST /api/v1/auth/login returns 200 with JWT token and owner user on valid credentials', async () => {
  const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: `  ${testOwner.email.toUpperCase()}  `,
      password: testPassword,
    }),
  });
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(typeof body.data.token, 'string');
  assert.ok(body.data.token.length > 20);
  assert.deepEqual(body.data.user, {
    id: testOwner.id,
    email: testOwner.email,
    name: testOwner.name,
  });

  const decoded = jwt.verify(body.data.token, env.jwtSecret);
  assert.equal(decoded.sub, testOwner.id);
  assert.equal(decoded.email, testOwner.email);
  assert.equal(decoded.role, 'owner');

  validToken = body.data.token;
});

test('5. GET /api/v1/admin/orders without Authorization header returns 401 UNAUTHORIZED', async () => {
  const res = await fetch(`${baseUrl}/api/v1/admin/orders`);
  const body = await res.json();

  assert.equal(res.status, 401);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'UNAUTHORIZED');
});

test('6. GET /api/v1/admin/orders with malformed/invalid Bearer token returns 401 UNAUTHORIZED', async () => {
  const res = await fetch(`${baseUrl}/api/v1/admin/orders`, {
    headers: { Authorization: 'Bearer invalid.jwt.token' },
  });
  const body = await res.json();

  assert.equal(res.status, 401);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'UNAUTHORIZED');
});

test('7. GET /api/v1/admin/orders with expired JWT returns 401 UNAUTHORIZED', async () => {
  const expiredToken = jwt.sign(
    { sub: testOwner.id, email: testOwner.email, role: 'owner' },
    env.jwtSecret,
    { expiresIn: -10 },
  );

  const res = await fetch(`${baseUrl}/api/v1/admin/orders`, {
    headers: { Authorization: `Bearer ${expiredToken}` },
  });
  const body = await res.json();

  assert.equal(res.status, 401);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'UNAUTHORIZED');
});

test('8. GET /api/v1/auth/me with valid Bearer token returns authenticated owner profile', async () => {
  assert.ok(validToken, 'Expected validToken from login test');

  const res = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${validToken}` },
  });
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.deepEqual(body.data.user, {
    id: testOwner.id,
    email: testOwner.email,
    role: 'owner',
  });
});

test('9. GET /api/v1/admin/__auth-guard-probe with valid Bearer token passes auth guard (returns 404 NOT_FOUND)', async () => {
  assert.ok(validToken, 'Expected validToken from login test');

  const res = await fetch(`${baseUrl}/api/v1/admin/__auth-guard-probe`, {
    headers: { Authorization: `Bearer ${validToken}` },
  });
  const body = await res.json();

  assert.notEqual(res.status, 401);
  assert.equal(res.status, 404);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'NOT_FOUND');
});

