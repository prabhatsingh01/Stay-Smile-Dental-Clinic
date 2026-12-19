// Tests for the December 2026 update: compulsory age, Indian mobile validation, SSDC Patient IDs,
// Patient ID based treatments and billing, lab expenses, priced medicines, SMTP invoice email,
// admin/staff financial permissions and admin password reset.
// Runs against a throwaway embedded database and a local SMTP server; nothing leaves this machine.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SMTPServer } from 'smtp-server';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssdc-test2-'));
process.env.PGLITE_DIR = dir;
process.env.DATABASE_URL = '';
process.env.ADMIN_EMAIL = 'owner@test.local';
process.env.ADMIN_PASSWORD = 'owner-pass-123';
process.env.SMS_PROVIDER = 'log';
process.env.NODE_ENV = 'test';
process.env.APP_URL = 'https://clinic.example.test';
// Empty (not deleted) so dotenv cannot fill them from the real server/.env.
for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM_EMAIL', 'SMTP_FROM_NAME']) process.env[k] = '';

const { createApp } = await import('../src/createApp.js');
const { db } = await import('../src/db/index.js');
const { today } = await import('../src/services/time.js');
const { checkIndianMobile } = await import('../src/services/phone.js');

let server;
let base;
let smtp;
let smtpPort;
const inbox = [];
const jar = {};
const year = today().slice(0, 4);

async function api(method, url, body, who = 'admin') {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(jar[who] ? { Cookie: jar[who] } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = res.headers.get('set-cookie');
  if (set) jar[who] = set.split(';')[0];
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json() : await res.arrayBuffer();
  return { status: res.status, data, type };
}

const waitFor = async (fn, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 50));
  }
  return null;
};

before(async () => {
  // A local SMTP server that accepts one login and keeps every message in memory.
  smtp = new SMTPServer({
    secure: false,
    authOptional: false,
    disabledCommands: ['STARTTLS'],
    allowInsecureAuth: true,
    onAuth(auth, _s, cb) {
      if (auth.username === 'clinic@test.local' && auth.password === 'app-password-1234') return cb(null, { user: auth.username });
      return cb(new Error('Invalid login'));
    },
    onData(stream, session, cb) {
      const chunks = [];
      stream.on('data', (c) => chunks.push(c));
      stream.on('end', () => {
        inbox.push({ to: session.envelope.rcptTo.map((r) => r.address), raw: Buffer.concat(chunks).toString('utf8') });
        cb();
      });
    },
  });
  await new Promise((resolve) => smtp.listen(0, '127.0.0.1', resolve));
  smtpPort = smtp.server.address().port;

  const app = await createApp();
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
  assert.equal((await api('POST', '/auth/login', { email: 'owner@test.local', password: 'owner-pass-123', portal: 'admin' })).status, 200);
  await api('POST', '/auth/users', { name: 'Reception', email: 'reception@test.local', role: 'staff', password: 'reception-123' });
  assert.equal((await api('POST', '/auth/login', { email: 'reception@test.local', password: 'reception-123', portal: 'staff' }, 'staff')).status, 200);
});

after(async () => {
  server?.close();
  smtp?.close();
  await db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const ids = {};

test('1. registration requires a valid age; date of birth is not needed', async () => {
  const noAge = await api('POST', '/patients', { full_name: 'Neha Sharma', mobile: '9810012345' });
  assert.equal(noAge.status, 400);
  assert.ok(noAge.data.fields.age);
  for (const age of ['abc', -1, 121, 30.5]) {
    const r = await api('POST', '/patients', { full_name: 'Neha Sharma', mobile: '9810012345', age });
    assert.equal(r.status, 400, `age ${age}`);
    assert.ok(r.data.fields.age, `age ${age}`);
  }
  const ok = await api('POST', '/patients', { full_name: 'Neha Sharma', mobile: '+91 98100 12345', age: '29', email: 'neha@example.com', gender: 'female' });
  assert.equal(ok.status, 201);
  assert.equal(ok.data.age, 29);
  assert.equal(ok.data.mobile, '9810012345');
  ids.p1 = ok.data.id;
  ids.code1 = ok.data.patient_code;
  const prof = await api('GET', `/patients/${ids.p1}`);
  assert.equal(prof.data.patient.age, 29);
  const list = await api('GET', '/patients?search=Neha');
  assert.equal(list.data.rows[0].age, 29);
  // Editing keeps age compulsory
  const edit = await api('PUT', `/patients/${ids.p1}`, { full_name: 'Neha Sharma', mobile: '9810012345', email: 'neha@example.com', age: '' });
  assert.equal(edit.status, 400);
  assert.ok(edit.data.fields.age);
});

test('2. invalid Indian mobile numbers are rejected on the server', async () => {
  const bad = ['98100abcde', '98100', '981001234567', '0000000000', '1111111111', '9999999999', '5123456789', '9876543210', '6789012345', '9000000000', '+1 9810012345', '98-10-01-23-4x'];
  for (const m of bad) {
    assert.equal(checkIndianMobile(m).ok, false, m);
    const r = await api('POST', '/patients', { full_name: 'Test Person', mobile: m, age: 30 });
    assert.equal(r.status, 400, m);
    assert.ok(r.data.fields.mobile, m);
  }
  for (const m of ['9810012346', '+91 98100 12347', '+919810012348', '09810012349', '7011-223-344', '6280012345']) assert.equal(checkIndianMobile(m).ok, true, m);
  // Website bookings use the same rules
  const pub = await api('POST', '/public/appointments', { name: 'Web User', mobile: '1111111111', treatment: 'Tooth Extraction', date: today(), time: '10:00' }, 'anon');
  assert.equal(pub.status, 400);
  assert.ok(pub.data.fields.mobile);
});

test('3. Patient IDs use SSDC-YYYY-NNNN, are unique and safe under concurrent registrations', async () => {
  assert.equal(ids.code1, `SSDC-${year}-0001`);
  const results = await Promise.all(
    Array.from({ length: 8 }, (_, i) => api('POST', '/patients', { full_name: `Parallel Patient ${i}`, mobile: `98200${String(10000 + i * 7).padStart(5, '0')}`, age: 20 + i })),
  );
  assert.ok(results.every((r) => r.status === 201), JSON.stringify(results.map((r) => r.data)));
  const codes = results.map((r) => r.data.patient_code);
  assert.equal(new Set(codes).size, 8);
  assert.ok(codes.every((c) => /^SSDC-\d{4}-\d{4}$/.test(c)));
  const all = (await db.many('SELECT patient_code FROM patients')).map((x) => x.patient_code);
  assert.equal(new Set(all).size, all.length);
  await assert.rejects(db.query(`INSERT INTO patients (patient_code, full_name, mobile) VALUES ($1,'Dup','9810099999')`, [ids.code1]));
});

test('4. search and exact lookup by Patient ID', async () => {
  const r = await api('GET', `/patients/by-code/${ids.code1.toLowerCase()}`);
  assert.equal(r.status, 200);
  assert.equal(r.data.full_name, 'Neha Sharma');
  assert.equal(r.data.mobile, '9810012345');
  assert.equal((await api('GET', '/patients/by-code/SSDC-1999-9999')).status, 404);
  assert.equal((await api('GET', `/patients?search=${ids.code1}`)).data.total, 1);
});

test('5. treatments are added by Patient ID and appear in the patient history', async () => {
  const unknown = await api('POST', '/treatments', { patient_code: 'SSDC-1999-0001', treatment_name: 'Scaling', estimated_cost: 800 });
  assert.equal(unknown.status, 400);
  const t1 = await api('POST', '/treatments', { patient_code: ids.code1, treatment_name: 'Root Canal Treatment', tooth_number: '36', estimated_cost: 6000, status: 'completed', dentist_name: 'Dr. Bandana Kumari', clinical_notes: 'Access opening' }, 'staff');
  assert.equal(t1.status, 201);
  const t2 = await api('POST', '/treatments', { patient_code: ids.code1, treatment_name: 'Dental Crown', tooth_number: '36', estimated_cost: 4500, status: 'in_progress' }, 'staff');
  const t3 = await api('POST', '/treatments', { patient_code: ids.code1, treatment_name: 'Teeth Whitening', estimated_cost: 3000, status: 'planned' }, 'staff');
  ids.t1 = t1.data.treatment.id;
  ids.t2 = t2.data.treatment.id;
  ids.t3 = t3.data.treatment.id;
  const prof = await api('GET', `/patients/${ids.p1}`, null, 'staff');
  assert.equal(prof.data.treatments.length, 3);
  assert.ok(prof.data.treatments.every((t) => t.patient_code === ids.code1 && t.invoice_id === null));
  const byCode = await api('GET', `/treatments?patient_code=${ids.code1}`, null, 'staff');
  assert.equal(byCode.data.total, 3);
});

test('6-9. invoice fetches unbilled treatments, adds lab expenses and priced medicines, totals are recalculated on the server', async () => {
  const un = await api('GET', `/treatments/unbilled?patient_code=${ids.code1}`, null, 'staff');
  assert.equal(un.status, 200);
  assert.equal(un.data.patient.full_name, 'Neha Sharma');
  assert.deepEqual(un.data.rows.map((t) => t.id).sort(), [ids.t1, ids.t2].sort()); // planned treatment is not billable yet

  const noPrice = await api('POST', '/invoices', { patient_code: ids.code1, items: [{ treatment_id: ids.t1, treatment_name: 'x', rate: 1 }], medications: [{ medicine_name: 'Amoxicillin', quantity: 10 }] }, 'staff');
  assert.equal(noPrice.status, 400);
  assert.ok(noPrice.data.fields['medications.0.unit_price']);

  const body = {
    patient_code: ids.code1,
    client_ref: 'form-123',
    additional_charges: 100,
    // The client sends a tampered rate: the server uses the treatment's recorded cost instead.
    items: [{ treatment_id: ids.t1, treatment_name: 'Anything', rate: 1, discount: 500 }, { treatment_id: ids.t2, treatment_name: 'Anything', rate: 99999 }],
    expenses: [
      { expense_name: 'Dental Lab Charges', description: 'Crown fabrication lab', quantity: 1, unit_price: 1200 },
      { expense_name: 'X-ray Charges', quantity: 2, unit_price: 150 },
    ],
    medications: [
      { medicine_name: 'Amoxicillin 500mg', duration: '5 days', quantity: 15, unit_price: 8 },
      { medicine_name: 'Ibuprofen 400mg', duration: '3 days', quantity: 6, unit_price: 5.5 },
    ],
    payment: { amount: 5000, method: 'upi', reference: 'UTR1' },
  };
  const inv = await api('POST', '/invoices', body, 'staff');
  assert.equal(inv.status, 201, JSON.stringify(inv.data));
  const d = inv.data;
  assert.equal(d.subtotal, 10500); // 6000 + 4500 treatment charges
  assert.equal(d.discount_total, 500);
  assert.equal(d.expense_total, 1500); // 1200 + 2*150
  assert.equal(d.medicine_total, 153); // 15*8 + 6*5.5
  assert.equal(d.additional_charges, 100);
  assert.equal(d.total, 10500 - 500 + 1500 + 153 + 100);
  assert.equal(d.amount_paid, 5000);
  assert.equal(d.balance, d.total - 5000);
  assert.equal(d.items.length, 2);
  assert.ok(d.items.every((i) => i.treatment_id));
  assert.equal(d.items.find((i) => i.treatment_id === ids.t1).treatment_name, 'Root Canal Treatment');
  assert.equal(d.expenses.length, 2);
  assert.equal(d.medications[0].amount, 120);
  ids.inv = d.id;
  ids.invTotal = d.total;

  // Double submit of the same form returns the same invoice instead of a second one.
  const again = await api('POST', '/invoices', body, 'staff');
  assert.equal(again.status, 200);
  assert.equal(again.data.id, ids.inv);
  assert.equal((await db.one('SELECT COUNT(*)::int AS n FROM invoices')).n, 1);
  assert.equal((await db.one('SELECT COUNT(*)::int AS n FROM payments')).n, 1);

  // The same treatment cannot be billed twice.
  const twice = await api('POST', '/invoices', { patient_code: ids.code1, items: [{ treatment_id: ids.t1, treatment_name: 'x', rate: 0 }] }, 'staff');
  assert.equal(twice.status, 409);
  await assert.rejects(db.query('INSERT INTO invoice_items (invoice_id, treatment_id, treatment_name) VALUES ($1,$2,$3)', [ids.inv, ids.t1, 'dup']));
  assert.equal((await api('GET', `/treatments/unbilled?patient_id=${ids.p1}`, null, 'staff')).data.rows.length, 0);
  const prof = await api('GET', `/patients/${ids.p1}`, null, 'staff');
  assert.equal(prof.data.treatments.find((t) => t.id === ids.t1).invoice_number, d.invoice_number);
  assert.equal(prof.data.patient.outstanding, d.total - 5000);

  // A billed treatment's cost is fixed; other details can still be edited.
  const costEdit = await api('PUT', `/treatments/${ids.t1}`, { treatment_name: 'Root Canal Treatment', estimated_cost: 7000, status: 'completed' }, 'staff');
  assert.equal(costEdit.status, 400);
  const notesEdit = await api('PUT', `/treatments/${ids.t1}`, { treatment_name: 'Root Canal Treatment', estimated_cost: 6000, status: 'completed', clinical_notes: 'Obturation done' }, 'staff');
  assert.equal(notesEdit.status, 200);

  // Editing the invoice keeps its own treatment links (no false "already billed" error).
  const edit = await api('PUT', `/invoices/${ids.inv}`, { ...body, payment: undefined, client_ref: undefined, additional_charges: 0 }, 'staff');
  assert.equal(edit.status, 200, JSON.stringify(edit.data));
  assert.equal(edit.data.total, ids.invTotal - 100);
  ids.invTotal = edit.data.total;
  const auditRow = await db.one(`SELECT details FROM audit_logs WHERE entity = 'invoice' AND action = 'update' ORDER BY id DESC LIMIT 1`);
  assert.equal(auditRow.details.before.total - auditRow.details.after.total, 100);
});

test('7b. payments: overpayment guard, idempotent submit, staff receipts', async () => {
  const bal = ids.invTotal - 5000;
  const over = await api('POST', '/payments', { patient_id: ids.p1, invoice_id: ids.inv, amount: bal + 1, method: 'cash' }, 'staff');
  assert.equal(over.status, 400);
  const p = await api('POST', '/payments', { patient_id: ids.p1, invoice_id: ids.inv, amount: 1000, method: 'cash', client_ref: 'pay-1' }, 'staff');
  assert.equal(p.status, 201);
  const dup = await api('POST', '/payments', { patient_id: ids.p1, invoice_id: ids.inv, amount: 1000, method: 'cash', client_ref: 'pay-1' }, 'staff');
  assert.equal(dup.status, 200);
  assert.equal(dup.data.id, p.data.id);
  const receipt = await api('GET', `/payments/${p.data.id}/receipt.pdf`, null, 'staff');
  assert.equal(receipt.type, 'application/pdf');
  ids.pay = p.data.id;
});

test('10-11. invoice email over SMTP: missing setup, missing patient email, success with PDF, failure handling, resend', async () => {
  // Not configured yet
  const notSet = await api('POST', `/invoices/${ids.inv}/email`, null, 'staff');
  assert.equal(notSet.status, 400);
  assert.match(notSet.data.error, /not set up/i);
  assert.equal((await db.one('SELECT emailed_at FROM invoices WHERE id = $1', [ids.inv])).emailed_at, null);

  // Staff cannot read or change SMTP settings
  assert.equal((await api('GET', '/admin/smtp', null, 'staff')).status, 403);
  assert.equal((await api('PUT', '/admin/smtp', { host: 'x', port: 25, user: 'x@y.z' }, 'staff')).status, 403);

  const save = await api('PUT', '/admin/smtp', { host: '127.0.0.1', port: smtpPort, secure: false, user: 'clinic@test.local', password: 'app-password-1234', fromEmail: 'clinic@test.local', fromName: 'Stay Smile Dental Care' });
  assert.equal(save.status, 200);
  assert.equal(save.data.passwordSet, true);
  assert.equal(save.data.password, undefined);
  const raw = await db.one(`SELECT value FROM settings WHERE key = 'smtp_secure'`);
  assert.ok(!JSON.stringify(raw.value).includes('app-password-1234'), 'password must be stored encrypted');
  const settings = await api('GET', '/admin/settings');
  assert.ok(!JSON.stringify(settings.data).includes('smtp_secure'));
  const backup = await api('GET', '/admin/backup');
  assert.equal(backup.status, 200);
  assert.ok(!JSON.stringify(backup.data).includes('passEnc'));

  assert.equal((await api('POST', '/admin/smtp/verify')).status, 200);

  // Patient without an email address gets a clear warning
  const noMail = await api('POST', '/patients', { full_name: 'No Mail Person', mobile: '9810054321', age: 50 });
  const inv2 = await api('POST', '/invoices', { patient_id: noMail.data.id, expenses: [{ expense_name: 'X-ray Charges', quantity: 1, unit_price: 300 }] }, 'staff');
  const w = await api('POST', `/invoices/${inv2.data.id}/email`, null, 'staff');
  assert.equal(w.status, 400);
  assert.equal(w.data.data.noEmail, true);

  // Success
  const sent = await api('POST', `/invoices/${ids.inv}/email`, null, 'staff');
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  assert.equal(sent.data.to, 'neha@example.com');
  const msg = await waitFor(() => inbox.find((m) => m.to.includes('neha@example.com')));
  assert.ok(msg, 'email arrived at the SMTP server');
  assert.match(msg.raw, /Subject: Invoice INV-/);
  assert.match(msg.raw, /Content-Type: application\/pdf/);
  assert.match(msg.raw, /filename=INV-\d{4}-\d+\.pdf/);
  const afterSend = await api('GET', `/invoices/${ids.inv}`, null, 'staff');
  assert.ok(afterSend.data.emailed_at);
  assert.equal(afterSend.data.emails[0].status, 'sent');

  // Failure: wrong password. Delivery fails, the attempt is logged, and the invoice is not marked emailed.
  await api('PUT', '/admin/smtp', { host: '127.0.0.1', port: smtpPort, secure: false, user: 'clinic@test.local', password: 'wrong-password', fromEmail: 'clinic@test.local' });
  assert.equal((await api('POST', '/admin/smtp/verify')).status, 502);
  const p3 = await api('POST', '/patients', { full_name: 'Mail Fail', mobile: '9810054322', age: 40, email: 'fail@example.com' });
  const inv3 = await api('POST', '/invoices', { patient_id: p3.data.id, expenses: [{ expense_name: 'Other Miscellaneous Expenses', quantity: 1, unit_price: 100 }] }, 'staff');
  const failed = await api('POST', `/invoices/${inv3.data.id}/email`, null, 'staff');
  assert.equal(failed.status, 502);
  assert.match(failed.data.error, /not sent/i);
  const inv3After = await api('GET', `/invoices/${inv3.data.id}`, null, 'staff');
  assert.equal(inv3After.data.emailed_at, null);
  assert.equal(inv3After.data.emails[0].status, 'failed');

  // Unreachable server
  await api('PUT', '/admin/smtp', { host: '127.0.0.1', port: 1, secure: false, user: 'clinic@test.local', password: 'app-password-1234' });
  assert.equal((await api('POST', `/invoices/${inv3.data.id}/email`, null, 'staff')).status, 502);

  // Fix the settings (password kept when left empty) and resend
  await api('PUT', '/admin/smtp', { host: '127.0.0.1', port: smtpPort, secure: false, user: 'clinic@test.local', password: 'app-password-1234', fromEmail: 'clinic@test.local' });
  await api('PUT', '/admin/smtp', { host: '127.0.0.1', port: smtpPort, secure: false, user: 'clinic@test.local', fromEmail: 'clinic@test.local' });
  const resend = await api('POST', `/invoices/${ids.inv}/email`, null, 'staff');
  assert.equal(resend.status, 200);
  const log = (await api('GET', `/invoices/${ids.inv}`)).data.emails;
  assert.equal(log.filter((e) => e.status === 'sent').length, 2);
});

test('12. appointments are created as Scheduled without any confirmation step', async () => {
  const day = (() => {
    const d = new Date(`${today()}T00:00:00Z`);
    do d.setUTCDate(d.getUTCDate() + 1);
    while (d.getUTCDay() === 1);
    return d.toISOString().slice(0, 10);
  })();
  const a = await api('POST', '/appointments', { patient_id: ids.p1, appointment_date: day, appointment_time: '11:00', treatment: 'Check-up' }, 'staff');
  assert.equal(a.status, 201);
  assert.equal(a.data.status, 'scheduled');
  const old = await api('POST', '/appointments', { patient_id: ids.p1, appointment_date: day, appointment_time: '11:30', status: 'confirmed' }, 'staff');
  assert.equal(old.data.status, 'scheduled');
  const web = await api('POST', '/public/appointments', { name: 'Web Patient', mobile: '9810077777', treatment: 'Tooth Extraction', date: day, time: '12:00' }, 'anon');
  assert.equal(web.data.status, 'scheduled');
  assert.equal((await api('PATCH', `/appointments/${a.data.id}/status`, { status: 'cancelled' }, 'staff')).data.appointment.status, 'cancelled');
  const r = await api('POST', `/appointments/${old.data.id}/reschedule`, { appointment_date: day, appointment_time: '18:00' }, 'staff');
  assert.equal(r.data.status, 'scheduled');
  assert.equal((await api('GET', `/appointments/${old.data.id}`)).data.status, 'rescheduled');
});

test('13-15. staff cannot reach clinic-wide finance; staff can take payments; admin sees full reports', async () => {
  // Blocked on the server, whatever the browser does
  for (const url of ['/payments/summary', '/reports/revenue', '/reports/daily-collection', '/reports/monthly-collection', '/reports/payment-methods', '/reports/billing-categories', '/reports/transactions', '/reports/transactions?format=xlsx', '/admin/backup', '/admin/audit']) {
    assert.equal((await api('GET', url, null, 'staff')).status, 403, url);
  }
  const list = await api('GET', '/reports', null, 'staff');
  assert.ok(!list.data.includes('revenue') && list.data.includes('patients'));
  // Staff transaction list is limited to today (or one patient)
  await db.query(`UPDATE payments SET paid_at = now() - interval '40 days' WHERE id = (SELECT MIN(id) FROM payments)`);
  const staffList = await api('GET', '/payments?limit=100', null, 'staff');
  assert.equal(staffList.data.scope, 'today');
  assert.ok(staffList.data.rows.every((p) => p.pay_date === today()));
  const adminList = await api('GET', '/payments?limit=100');
  assert.ok(adminList.data.total > staffList.data.total);
  const patientHistory = await api('GET', `/payments?patient_id=${ids.p1}&limit=100`, null, 'staff');
  assert.equal(patientHistory.data.scope, 'patient');
  assert.equal(patientHistory.data.total, 2);
  // One patient's own payment export is allowed
  assert.equal((await api('GET', `/reports/transactions?patient_id=${ids.p1}`, null, 'staff')).status, 200);

  const todayFig = await api('GET', '/payments/today', null, 'staff');
  assert.equal(todayFig.status, 200);
  assert.equal(todayFig.data.payments_today, 1);
  assert.equal(todayFig.data.today_collection, 1000);
  assert.ok(todayFig.data.outstanding_balance > 0);
  assert.equal(todayFig.data.total_received, undefined);

  const dash = await api('GET', '/dashboard', null, 'staff');
  assert.equal(dash.status, 200);
  assert.equal(dash.data.finance.today_collection, 1000);
  assert.ok(!('charts' in dash.data));
  assert.ok(dash.data.stats.total_patients >= 9);
  assert.ok(dash.data.lists.activity.length > 0);

  // Admin: full analytics, refunds and category reports
  assert.equal((await api('POST', `/payments/${ids.pay}/reverse`, { type: 'refunded', reason: 'Test refund' })).status, 200);
  const sum = await api('GET', '/payments/summary');
  assert.equal(sum.status, 200);
  for (const k of ['total_received', 'today', 'this_month', 'this_year', 'cash', 'upi', 'card', 'online', 'outstanding', 'refunded']) assert.ok(k in sum.data.totals, k);
  assert.equal(sum.data.totals.refunded, 1000);
  assert.equal(sum.data.billed.expenses, 1500 + 300 + 100);
  const cat = await api('GET', `/reports/billing-categories?from=${year}-01-01&to=${today()}`);
  assert.equal(cat.status, 200);
  assert.equal(cat.data[0].totals.expenses, 1900);
});

test('16-17. admin and staff password reset by email: single use, expiry, no account disclosure, old sessions end', async () => {
  // Make SMTP valid again for this test
  await api('PUT', '/admin/smtp', { host: '127.0.0.1', port: smtpPort, secure: false, user: 'clinic@test.local', password: 'app-password-1234', fromEmail: 'clinic@test.local' });
  inbox.length = 0;

  const known = await api('POST', '/auth/forgot-password', { email: 'owner@test.local' }, 'anon');
  const unknown = await api('POST', '/auth/forgot-password', { email: 'nobody@test.local' }, 'anon');
  const staff = await api('POST', '/auth/forgot-password', { email: 'reception@test.local' }, 'anon');
  assert.equal(known.status, 200);
  assert.deepEqual(known.data, unknown.data); // identical answer: does not reveal whether the account exists
  assert.deepEqual(known.data, staff.data);
  const mail = await waitFor(() => inbox.find((m) => m.to.includes('owner@test.local')));
  assert.ok(mail, 'reset email sent to the admin');
  await new Promise((r) => setTimeout(r, 300));
  // Staff accounts get their own link (to the staff reset page); unknown addresses get nothing.
  const staffMail = await waitFor(() => inbox.find((m) => m.to.includes('reception@test.local')));
  assert.ok(staffMail && staffMail.raw.replace(/=\r?\n/g, '').replace(/=3D/g, '=').includes('/staff/reset-password?token='), 'staff reset link');
  assert.equal(inbox.filter((m) => !m.to.includes('owner@test.local') && !m.to.includes('reception@test.local')).length, 0, 'no email for unknown accounts');
  const body = mail.raw.replace(/=\r?\n/g, '').replace(/=3D/g, '=');
  const token = body.match(/reset-password\?token=([A-Za-z0-9_-]+)/)[1];
  assert.ok(body.includes('https://clinic.example.test/admin/reset-password?token='));
  assert.ok(!body.includes('owner-pass-123'), 'never emails the old password');

  const rows = await db.many('SELECT * FROM password_resets');
  assert.equal(rows.length, 2); // one for the admin, one for the staff account
  assert.ok(rows.every((x) => x.token_hash !== token)); // only hashes are stored // only a hash is stored
  const minutes = (new Date(rows[0].expires_at) - new Date(rows[0].created_at)) / 60000;
  assert.ok(minutes >= 15 && minutes <= 30);

  assert.equal((await api('POST', '/auth/reset-password/check', { token }, 'anon')).status, 200);
  const weak = await api('POST', '/auth/reset-password', { token, password: 'short' }, 'anon');
  assert.equal(weak.status, 400);
  const ok = await api('POST', '/auth/reset-password', { token, password: 'brand-new-pass-456' }, 'anon');
  assert.equal(ok.status, 200);
  // Single use
  assert.equal((await api('POST', '/auth/reset-password', { token, password: 'another-pass-789' }, 'anon')).status, 400);
  assert.equal((await api('POST', '/auth/reset-password/check', { token }, 'anon')).status, 400);
  // The session opened with the old password is signed out
  assert.equal((await api('GET', '/auth/me')).status, 401);
  assert.equal((await api('POST', '/auth/login', { email: 'owner@test.local', password: 'owner-pass-123', portal: 'admin' })).status, 401);
  assert.equal((await api('POST', '/auth/login', { email: 'owner@test.local', password: 'brand-new-pass-456', portal: 'admin' })).status, 200);
  const hash = (await db.one(`SELECT password_hash FROM users WHERE email = 'owner@test.local'`)).password_hash;
  assert.match(hash, /^\$2[aby]\$12\$/);
  assert.ok((await db.many(`SELECT action FROM audit_logs WHERE action LIKE 'password_reset%'`)).some((a) => a.action === 'password_reset_completed'));

  // Expired token
  inbox.length = 0;
  await api('POST', '/auth/forgot-password', { email: 'owner@test.local' }, 'anon');
  const mail2 = await waitFor(() => inbox.find((m) => m.to.includes('owner@test.local')));
  const token2 = mail2.raw.replace(/=\r?\n/g, '').replace(/=3D/g, '=').match(/reset-password\?token=([A-Za-z0-9_-]+)/)[1];
  await db.query(`UPDATE password_resets SET expires_at = now() - interval '1 minute' WHERE used_at IS NULL`);
  assert.equal((await api('POST', '/auth/reset-password', { token: token2, password: 'expired-pass-000' }, 'anon')).status, 400);

  // Rate limit on reset requests (5 per 15 minutes per address)
  const r5 = await api('POST', '/auth/forgot-password', { email: 'owner@test.local' }, 'anon');
  assert.equal(r5.status, 200);
  const r6 = await api('POST', '/auth/forgot-password', { email: 'owner@test.local' }, 'anon');
  assert.equal(r6.status, 429);
});

test('18. both clinic phone numbers are published for the website', async () => {
  const s = await api('GET', '/public/settings', null, 'anon');
  // Update 3: the numbers were swapped; Update 4: the first one is written exactly as 09555405839.
  assert.equal(s.data.clinic.phone, '09555405839');
  assert.equal(s.data.clinic.phoneDisplay, '09555405839');
  assert.equal(s.data.clinic.phone2, '+918076536165');
  assert.equal(s.data.clinic.phone2Display, '080765 36165');
  assert.equal(s.data.clinic.adminEmail, undefined, 'the admin email is not public');
});
