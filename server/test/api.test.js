import { fileURLToPath } from 'node:url';
/**
 * End-to-end API tests against a real PostgreSQL database (DATABASE_URL).
 * They create a throw-away user and delete it afterwards. Skipped when the DB is unreachable.
 * Currency calls use whatever rates are cached/available (falls back to bundled rates offline).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createApp } from '../src/app.js';
import { migrate } from '../src/migrate.js';
import { pool } from '../src/db.js';
import { shutdownOcr } from '../src/services/ocr.js';

process.env.NODE_ENV = 'test';
let server; let base; let token; let dbOk = true;
const email = `test-${Date.now()}@example.com`;

async function call(method, path, body, { auth = true, form } = {}) {
  const headers = {};
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(`${base}${path}`, { method, headers, body: payload });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

before(async () => {
  try { await migrate({ log: () => {} }); } catch { dbOk = false; return; }
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  if (dbOk) await pool.query('DELETE FROM users WHERE email = $1', [email]);
  server?.close();
  await shutdownOcr();
  await pool.end();
});

test('API flow: register → expenses → budgets → alerts → analytics', { timeout: 120000 }, async (t) => {
  if (!dbOk) return t.skip('database unavailable');

  let r = await call('POST', '/auth/register', { name: 'Test', email, password: 'short' }, { auth: false });
  assert.equal(r.status, 400, 'password validation');

  r = await call('POST', '/auth/register', { name: 'Test User', email, password: 'password123', baseCurrency: 'USD' }, { auth: false });
  assert.equal(r.status, 201);
  token = r.body.token;

  r = await call('POST', '/auth/register', { name: 'Again', email, password: 'password123' }, { auth: false });
  assert.equal(r.status, 409, 'duplicate email');

  r = await call('GET', '/expenses', null, { auth: false });
  assert.equal(r.status, 401, 'auth required');

  r = await call('GET', '/categories');
  assert.equal(r.body.length, 11, 'default categories created');
  const dining = r.body.find((c) => c.key === 'dining');

  // AI category suggestion
  r = await call('POST', '/receipts/suggest-category', { merchant: 'Starbucks' });
  assert.equal(r.body.categoryId, dining.id);

  // budget + expense that crosses the alert threshold
  r = await call('POST', '/budgets', { categoryId: dining.id, amount: 100, alertThreshold: 80 });
  assert.equal(r.status, 201);
  const today = new Date().toISOString().slice(0, 10);
  r = await call('POST', '/expenses', { amount: 85, currency: 'USD', categoryId: dining.id, merchant: 'Cafe', expenseDate: today });
  assert.equal(r.status, 201);
  assert.equal(r.body.alerts.length, 1);
  assert.equal(r.body.alerts[0].type, 'budget_warning');
  const expenseId = r.body.expense.id;

  // multi-currency normalisation
  r = await call('POST', '/expenses', { amount: 69000, currency: 'MNT', categoryId: dining.id, merchant: 'Modern Nomads', expenseDate: today,
    items: [{ name: 'Khuushuur', quantity: 6, unitPrice: 11500, total: 69000 }] });
  assert.equal(r.status, 201);
  assert.equal(r.body.expense.base_currency, 'USD');
  assert.ok(r.body.expense.base_amount > 12 && r.body.expense.base_amount < 35, `MNT→USD ${r.body.expense.base_amount}`);
  assert.equal(r.body.expense.items.length, 1);
  assert.equal(r.body.alerts[0].type, 'budget_exceeded');

  r = await call('GET', '/notifications');
  assert.equal(r.body.unread, 2);

  r = await call('GET', '/expenses?q=nomad');
  assert.equal(r.body.total, 1);

  r = await call('PUT', `/expenses/${expenseId}`, { amount: 90 });
  assert.equal(r.body.expense.amount, 90);

  r = await call('GET', '/analytics/summary');
  assert.equal(r.body.count, 2);
  assert.equal(r.body.byCategory[0].key, 'dining');

  r = await call('GET', '/analytics/insights');
  assert.ok(r.body.some((i) => i.type === 'forecast'));

  r = await call('GET', '/budgets');
  assert.equal(r.body[0].status, 'exceeded');

  // changing base currency re-normalises history
  r = await call('PATCH', '/users/me', { baseCurrency: 'EUR' });
  assert.equal(r.body.base_currency, 'EUR');
  r = await call('GET', '/expenses');
  assert.ok(r.body.data.every((e) => e.base_currency === 'EUR'));

  r = await call('DELETE', `/expenses/${expenseId}`);
  assert.equal(r.status, 204);
});

test('receipt upload runs OCR and parses the result', { timeout: 120000 }, async (t) => {
  if (!dbOk || !token) return t.skip('database unavailable');
  const file = fileURLToPath(new URL('../../samples/receipt-grocery-en.png', import.meta.url));
  if (!fs.existsSync(file)) return t.skip('run `npm run samples` first');
  const form = new FormData();
  form.append('image', new Blob([fs.readFileSync(file)], { type: 'image/png' }), 'receipt.png');
  const r = await call('POST', '/receipts', null, { form });
  assert.equal(r.status, 201);
  assert.equal(r.body.parsed.total, 13.81);
  assert.equal(r.body.parsed.merchant, 'FRESH MART');
  assert.equal(r.body.parsed.items.length, 4);
});
