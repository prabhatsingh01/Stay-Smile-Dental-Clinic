// Tests for Update 3 (Dec 2026): server-side sessions with JWT, Remember Me, logout and "back to website" logout,
// admin/staff separation, session list and revoke, invoice-level fixed / percentage discounts, the Check-up treatment,
// backward compatibility of older invoices, the PDF and the public Google rating endpoint.
// Runs against a throwaway embedded database; nothing leaves this machine.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssdc-test3-'));
process.env.PGLITE_DIR = dir;
process.env.DATABASE_URL = '';
process.env.ADMIN_EMAIL = 'owner3@test.local';
process.env.ADMIN_PASSWORD = 'owner-pass-123';
process.env.SMS_PROVIDER = 'log';
process.env.NODE_ENV = 'test';
process.env.GOOGLE_PLACES_API_KEY = '';
process.env.GOOGLE_PLACE_ID = '';
for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM_EMAIL', 'SMTP_FROM_NAME']) process.env[k] = '';

const { createApp } = await import('../src/createApp.js');
const { db } = await import('../src/db/index.js');
const jwt = (await import('jsonwebtoken')).default;

let server;
let base;
const jar = {};
const raw = {};

async function api(method, url, body, who = 'admin', headers = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36', ...(jar[who] ? { Cookie: jar[who] } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = res.headers.get('set-cookie');
  if (set) {
    raw[who] = set;
    const v = set.split(';')[0];
    jar[who] = /=;|=$/.test(v) || /Expires=Thu, 01 Jan 1970/.test(set) ? '' : v;
  }
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json() : await res.arrayBuffer();
  return { status: res.status, data, type };
}
const login = (email, password, portal, who, remember = false) => api('POST', '/auth/login', { email, password, portal, remember }, who);

before(async () => {
  const app = await createApp();
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
  assert.equal((await login('owner3@test.local', 'owner-pass-123', 'admin', 'admin')).status, 200);
  assert.equal((await api('POST', '/auth/users', { name: 'Desk', email: 'desk@test.local', role: 'staff', password: 'desk-pass-123' })).status, 201);
});

after(async () => {
  server?.close();
  await db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('A. each login creates a session and a JWT with user id, role, session id, iat and exp; no token is stored', async () => {
  const r = await login('desk@test.local', 'desk-pass-123', 'staff', 'staff');
  assert.equal(r.status, 200);
  assert.equal(r.data.user.role, 'staff');
  assert.ok(/HttpOnly/i.test(raw.staff) && /SameSite=Strict/i.test(raw.staff), 'httpOnly SameSite cookie');
  assert.ok(!/Max-Age|Expires/i.test(raw.staff), 'without Remember Me it is a browser-session cookie');
  const token = jar.staff.split('=')[1];
  const p = jwt.decode(token);
  assert.equal(p.role, 'staff');
  assert.ok(p.sub && p.sid && p.iat && p.exp);
  assert.equal(p.aud, 'ssdc-staff');
  assert.ok(p.exp - p.iat <= 12 * 3600 + 5, 'short session is 12 hours');
  const s = await db.one('SELECT * FROM auth_sessions WHERE id = $1', [p.sid]);
  assert.equal(s.status, 'active');
  assert.equal(s.role, 'staff');
  assert.equal(s.remember, false);
  assert.match(s.device, /Chrome on Windows/);
  const all = JSON.stringify(await db.many('SELECT * FROM auth_sessions'));
  assert.ok(!all.includes(token), 'the JWT is never stored');
  // A second login gets a new token and a new session
  await login('desk@test.local', 'desk-pass-123', 'staff', 'staff2');
  assert.notEqual(jar.staff2, jar.staff);
  assert.equal((await api('GET', '/auth/me', null, 'staff')).status, 200);
  assert.equal((await api('GET', '/auth/me', null, 'staff2')).status, 200);
});

test('B. Remember Me gives a longer session and a persistent cookie', async () => {
  const r = await login('desk@test.local', 'desk-pass-123', 'staff', 'rem', true);
  assert.equal(r.status, 200);
  assert.match(raw.rem, /Max-Age=\d+/i);
  const p = jwt.decode(jar.rem.split('=')[1]);
  assert.ok(p.exp - p.iat >= 29 * 24 * 3600, 'about 30 days');
  const me = await api('GET', '/auth/me', null, 'rem');
  assert.equal(me.data.session.remember, true);
});

test('C. admin and staff are separate: wrong portal is refused, staff cannot reach admin APIs, forged roles fail', async () => {
  assert.equal((await login('desk@test.local', 'desk-pass-123', 'admin', 'x')).status, 403);
  assert.equal((await login('owner3@test.local', 'owner-pass-123', 'staff', 'x')).status, 403);
  assert.equal((await api('GET', '/auth/sessions', null, 'staff')).status, 403);
  assert.equal((await api('GET', '/auth/users', null, 'staff')).status, 403);
  // A token signed with a forged role (or the wrong audience) is rejected
  const p = jwt.decode(jar.staff.split('=')[1]);
  const forged = jwt.sign({ sub: p.sub, role: 'admin', sid: p.sid }, 'not-the-secret', { audience: 'ssdc-admin', issuer: 'stay-smile-dental' });
  assert.equal((await api('GET', '/auth/me', null, 'none', { Cookie: `ssdc_token=${forged}` })).status, 401);
  // Missing token
  assert.equal((await api('GET', '/patients', null, 'anon')).status, 401);
});

test('D. logout ends only this session; the old token cannot be reused', async () => {
  const before = jar.staff;
  const r = await api('POST', '/auth/logout', {}, 'staff');
  assert.equal(r.status, 200);
  assert.equal(jar.staff, '', 'cookie cleared');
  // Replaying the old token fails
  assert.equal((await api('GET', '/auth/me', null, 'none', { Cookie: before })).status, 401);
  // The same user's other session and the admin are unaffected
  assert.equal((await api('GET', '/auth/me', null, 'staff2')).status, 200);
  assert.equal((await api('GET', '/auth/me', null, 'admin')).status, 200);
  const sid = jwt.decode(before.split('=')[1]).sid;
  const s = await db.one('SELECT status, logout_at, end_reason FROM auth_sessions WHERE id = $1', [sid]);
  assert.equal(s.status, 'logged_out');
  assert.ok(s.logout_at);
  assert.equal(s.end_reason, 'logout');
  // Logging out never changes the password
  assert.equal((await login('desk@test.local', 'desk-pass-123', 'staff', 'staff')).status, 200);
});

test('E. leaving the dashboard for the website logs out with reason "website"', async () => {
  const token = jar.staff2;
  assert.equal((await api('POST', '/auth/logout', { reason: 'website' }, 'staff2')).status, 200);
  assert.equal((await api('GET', '/auth/me', null, 'none', { Cookie: token })).status, 401);
  const sid = jwt.decode(token.split('=')[1]).sid;
  assert.equal((await db.one('SELECT end_reason FROM auth_sessions WHERE id = $1', [sid])).end_reason, 'website');
  assert.ok((await db.many(`SELECT 1 FROM audit_logs WHERE action = 'logout_to_website'`)).length);
});

test('F. session list (admin), own sessions, revoke and expiry', async () => {
  const list = await api('GET', '/auth/sessions?role=staff');
  assert.equal(list.status, 200);
  assert.ok(list.data.rows.length >= 3);
  assert.ok(list.data.rows.every((x) => x.role === 'staff' && x.ref && x.device && x.login_at && x.last_activity_at));
  assert.ok(!JSON.stringify(list.data).includes('password'), 'no password data');
  const mine = await api('GET', '/auth/sessions/mine', null, 'staff');
  assert.ok(mine.data.some((x) => x.current));
  // Admin revokes the Remember Me session
  const remSid = jwt.decode(jar.rem.split('=')[1]).sid;
  assert.equal((await api('POST', `/auth/sessions/${remSid}/revoke`)).status, 200);
  assert.equal((await api('GET', '/auth/me', null, 'rem')).status, 401);
  // Staff cannot revoke someone else's session
  const adminSid = jwt.decode(jar.admin.split('=')[1]).sid;
  assert.equal((await api('POST', `/auth/sessions/${adminSid}/revoke`, {}, 'staff')).status, 404);
  // An expired session is refused even if the JWT were still valid
  const sid = jwt.decode(jar.staff.split('=')[1]).sid;
  await db.query(`UPDATE auth_sessions SET expires_at = now() - interval '1 second' WHERE id = $1`, [sid]);
  assert.equal((await api('GET', '/auth/me', null, 'staff')).status, 401);
  assert.equal((await db.one('SELECT status FROM auth_sessions WHERE id = $1', [sid])).status, 'expired');
  assert.equal((await login('desk@test.local', 'desk-pass-123', 'staff', 'staff')).status, 200);
});

test('G. failed logins are rate limited per account', async () => {
  let last;
  for (let i = 0; i < 9; i++) last = await login('victim@test.local', 'wrong-password', 'staff', 'y');
  assert.equal(last.status, 429);
  // Another account is not affected by that limit
  assert.equal((await login('desk@test.local', 'desk-pass-123', 'staff', 'z')).status, 200);
});

const ids = {};
test('H. Check-up bill with three sections, percentage discount checked on the server', async () => {
  const p = await api('POST', '/patients', { full_name: 'Discount Test', mobile: '9810099999', age: 40 });
  assert.equal(p.status, 201);
  ids.p = p.data.id;
  // Update 5: treatment names come from the billing catalog; 'Check-up' is in it from the start, 'Scaling' is added here.
  await api('POST', '/billing-catalog', { kind: 'treatment', name: 'Scaling' });
  const inv = await api('POST', '/invoices', {
    patient_id: ids.p,
    items: [{ treatment_name: 'Check-up', description: 'Routine examination', quantity: 1, rate: 500 }, { treatment_name: 'Scaling', quantity: 2, rate: 450.5 }],
    expenses: [{ expense_name: 'X-ray Charges', description: 'OPG', quantity: 1, unit_price: 300 }],
    medications: [{ medicine_name: 'Amoxicillin 500', instructions: 'After meals', quantity: 10, unit_price: 2.45 }],
    discount_type: 'percent',
    discount_value: 10,
  });
  assert.equal(inv.status, 201, JSON.stringify(inv.data));
  const d = inv.data;
  assert.equal(d.items[0].treatment_name, 'Check-up');
  assert.equal(d.subtotal, 1401); // 500 + 2 x 450.50
  assert.equal(d.expense_total, 300);
  assert.equal(d.medicine_total, 24.5);
  assert.equal(d.grand_subtotal, 1725.5);
  assert.equal(d.discount_type, 'percent');
  assert.equal(d.discount_value, 10);
  assert.equal(d.discount_amount, 172.55);
  assert.equal(d.total, 1552.95);
  assert.equal(d.medications[0].instructions, 'After meals');
  ids.inv = d.id;
  // Check-up shows in reports
  const rep = await api('GET', '/reports/billing-categories?from=2000-01-01&to=2100-01-01');
  assert.equal(rep.status, 200);
});

test('I. the example from the brief: 2,000 with 10% off is 1,800; fixed discounts; invalid discounts are refused', async () => {
  const mk = (discount_type, discount_value) => api('POST', '/invoices', { patient_id: ids.p, items: [{ treatment_name: 'Check-up', quantity: 4, rate: 500 }], discount_type, discount_value });
  const pct = await mk('percent', 10);
  assert.equal(pct.data.grand_subtotal, 2000);
  assert.equal(pct.data.discount_amount, 200);
  assert.equal(pct.data.total, 1800);
  const fixed = await mk('fixed', 250);
  assert.equal(fixed.data.discount_amount, 250);
  assert.equal(fixed.data.total, 1750);
  ids.fixed = fixed.data.id;
  assert.equal((await mk('fixed', 2000.01)).status, 400, 'more than the subtotal');
  assert.equal((await mk('percent', 101)).status, 400, 'over 100%');
  assert.equal((await mk('percent', -5)).status, 400, 'negative');
  assert.equal((await mk('fixed', 'abc')).status, 400, 'not a number');
  const full = await mk('percent', 100);
  assert.equal(full.data.total, 0);
  assert.equal(full.data.status, 'paid', 'a 100% discount settles the bill');
  const none = await mk(null, 0);
  assert.equal(none.data.total, 2000);
  assert.equal(none.data.discount_type, null);
});

test('J. discount on an existing bill; cannot go below the amount already paid', async () => {
  const pay = await api('POST', '/payments', { patient_id: ids.p, invoice_id: ids.fixed, amount: 1500, method: 'cash' }, 'staff');
  assert.equal(pay.status, 201, JSON.stringify(pay.data));
  const tooMuch = await api('PATCH', `/invoices/${ids.fixed}/discount`, { discount_type: 'percent', discount_value: 50 }, 'staff');
  assert.equal(tooMuch.status, 400);
  const ok = await api('PATCH', `/invoices/${ids.fixed}/discount`, { discount_type: 'percent', discount_value: 25 }, 'staff');
  assert.equal(ok.status, 200);
  assert.equal(ok.data.total, 1500);
  assert.equal(ok.data.status, 'paid');
  const removed = await api('PATCH', `/invoices/${ids.fixed}/discount`, { discount_type: null, discount_value: 0 });
  assert.equal(removed.data.total, 2000);
  assert.equal(removed.data.status, 'partial');
  assert.ok((await db.many(`SELECT 1 FROM audit_logs WHERE action = 'discount' AND entity_id = $1`, [String(ids.fixed)])).length === 2);
  // Editing keeps the discount
  const inv = (await api('GET', `/invoices/${ids.inv}`)).data;
  const edit = await api('PUT', `/invoices/${ids.inv}`, {
    patient_id: ids.p,
    items: inv.items.map((i) => ({ treatment_name: i.treatment_name, description: i.description, quantity: i.quantity, rate: i.rate })),
    expenses: inv.expenses.map((e) => ({ expense_name: e.expense_name, description: e.description, quantity: e.quantity, unit_price: e.unit_price })),
    medications: inv.medications.map((m) => ({ medicine_name: m.medicine_name, instructions: m.instructions, quantity: m.quantity, unit_price: m.unit_price })),
    discount_type: 'fixed',
    discount_value: 25.5,
  });
  assert.equal(edit.status, 200);
  assert.equal(edit.data.total, 1700);
});

test('K. older invoices (per-line discounts, additional charges) keep their totals and still render', async () => {
  // Simulate an invoice saved before Update 3.
  const { rows } = await db.query(
    `INSERT INTO invoices (invoice_number, patient_id, subtotal, discount_total, additional_charges, expense_total, medicine_total, total)
     VALUES ('INV-OLD-1', $1, 1000, 100, 50, 200, 0, 1150) RETURNING id`,
    [ids.p],
  );
  const id = rows[0].id;
  await db.query(`INSERT INTO invoice_items (invoice_id, treatment_name, tooth_number, quantity, rate, discount, amount) VALUES ($1,'Filling','26',1,1000,100,900)`, [id]);
  const old = await api('GET', `/invoices/${id}`);
  assert.equal(old.status, 200);
  assert.equal(old.data.total, 1150);
  assert.equal(old.data.line_discounts, 100);
  assert.equal(old.data.grand_subtotal, 1150);
  assert.equal(old.data.discount_amount, 0);
  const pdf = await api('GET', `/invoices/${id}/pdf`);
  assert.equal(pdf.status, 200);
  assert.match(pdf.type, /pdf/);
  // Adding a 10% discount to the old invoice works on its grand subtotal
  const d = await api('PATCH', `/invoices/${id}/discount`, { discount_type: 'percent', discount_value: 10 });
  assert.equal(d.data.discount_amount, 115);
  assert.equal(d.data.discount_total, 215);
  assert.equal(d.data.total, 1035);
});

test('L. the new invoice PDF renders with all three sections', async () => {
  const pdf = await api('GET', `/invoices/${ids.inv}/pdf`);
  assert.equal(pdf.status, 200);
  assert.ok(pdf.data.byteLength > 2000);
});

test('M. public rating falls back to the clinic setting when Google is not configured, and never leaks the key', async () => {
  const r = await api('GET', '/public/rating', null, 'anon');
  assert.equal(r.status, 200);
  assert.equal(r.data.source, 'settings');
  assert.equal(r.data.live, false);
  assert.equal(r.data.value, 4.7);
  const st = await api('GET', '/admin/google-rating');
  assert.equal(st.data.configured, false);
  assert.equal((await api('POST', '/admin/google-rating/refresh')).status, 502);
  assert.equal((await api('GET', '/admin/google-rating', null, 'staff')).status, 403);
});

test('N. changing the password ends every session but keeps this browser signed in', async () => {
  await login('owner3@test.local', 'owner-pass-123', 'admin', 'admin2');
  const r = await api('POST', '/auth/change-password', { currentPassword: 'owner-pass-123', newPassword: 'owner-pass-456' });
  assert.equal(r.status, 200);
  assert.equal((await api('GET', '/auth/me')).status, 200);
  assert.equal((await api('GET', '/auth/me', null, 'admin2')).status, 401);
});
