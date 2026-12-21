// End-to-end API test against a fresh, throwaway embedded database.
// Run with: npm test   (from the server folder)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssdc-test-'));
process.env.PGLITE_DIR = dir;
process.env.DATABASE_URL = '';
process.env.ADMIN_EMAIL = 'admin@test.local';
for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM_EMAIL', 'SMTP_FROM_NAME']) process.env[k] = ''; // keep the real server/.env SMTP out of tests
process.env.ADMIN_PASSWORD = 'test-admin-pass-123';
process.env.SMS_PROVIDER = 'log';
process.env.NODE_ENV = 'test';

const { createApp } = await import('../src/createApp.js');
const { db } = await import('../src/db/index.js');
const { today, addDays, weekday } = await import('../src/services/time.js');

let server;
let base;
const jar = {};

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

// A clinic working day (not Monday) at least 2 days ahead.
function workingDay(offset = 2) {
  let d = addDays(today(), offset);
  while (weekday(d) === 1) d = addDays(d, 1);
  return d;
}
function monday() {
  let d = addDays(today(), 1);
  while (weekday(d) !== 1) d = addDays(d, 1);
  return d;
}

before(async () => {
  const app = await createApp();
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  server?.close();
  await db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const D1 = workingDay(2);
const D2 = workingDay(4);
const ids = {};

test('auth: protected routes need a session, login works', async () => {
  assert.equal((await api('GET', '/patients', null, 'anon')).status, 401);
  assert.equal((await api('POST', '/auth/login', { email: 'admin@test.local', password: 'wrong-password' })).status, 401);
  const ok = await api('POST', '/auth/login', { email: 'admin@test.local', password: 'test-admin-pass-123', portal: 'admin' });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.role, 'admin');
  assert.equal((await api('GET', '/auth/me')).data.user.email, 'admin@test.local');
});

test('public: settings, hours and slot availability', async () => {
  const s = await api('GET', '/public/settings', null, 'anon');
  assert.equal(s.data.clinic.name, 'Stay Smile Dental Care');
  assert.equal(s.data.clinic.whatsapp, '');
  const a = await api('GET', `/public/availability?date=${D1}`, null, 'anon');
  assert.equal(a.data.open, true);
  assert.equal(a.data.slots[0].time, '10:00');
  assert.ok(a.data.slots.some((x) => x.time === '20:30'));
  assert.ok(!a.data.slots.some((x) => x.time === '14:00'));
  const m = await api('GET', `/public/availability?date=${monday()}`, null, 'anon');
  assert.equal(m.data.open, false);
  assert.match(m.data.note, /call to confirm/i);
});

test('public booking: validation, hours, success and double-booking guard', async () => {
  const bad = await api('POST', '/public/appointments', { name: 'A', mobile: '123', treatment: '', date: D1, time: '10:00' }, 'anon');
  assert.equal(bad.status, 400);
  assert.ok(bad.data.fields.mobile && bad.data.fields.name);
  const offHours = await api('POST', '/public/appointments', { name: 'Ravi Kumar', mobile: '9812345670', treatment: 'Root Canal Treatment (RCT)', date: D1, time: '15:00' }, 'anon');
  assert.equal(offHours.status, 400);
  const mon = await api('POST', '/public/appointments', { name: 'Ravi Kumar', mobile: '9812345670', treatment: 'Root Canal Treatment (RCT)', date: monday(), time: '10:00' }, 'anon');
  assert.equal(mon.status, 400);
  const ok = await api('POST', '/public/appointments', { name: 'Ravi Kumar', mobile: '09812345670', email: 'ravi@example.com', treatment: 'Root Canal Treatment (RCT)', date: D1, time: '10:30', message: 'Pain in lower molar' }, 'anon');
  assert.equal(ok.status, 201);
  assert.equal(ok.data.status, 'scheduled'); // no confirmation step: scheduled straight away
  assert.equal(ok.data.smsStatus, 'logged');
  ids.booking = ok.data.id;
  const dup = await api('POST', '/public/appointments', { name: 'Someone Else', mobile: '9876500000', treatment: 'Tooth Extraction', date: D1, time: '10:30' }, 'anon');
  assert.equal(dup.status, 409);
  const sms = await db.many('SELECT * FROM sms_logs');
  assert.equal(sms.length, 1);
  assert.equal(sms[0].to_number, '9812345670');
});

test('patients: unique IDs, duplicate checks, shared family numbers, IDs never reused', async () => {
  const year = today().slice(0, 4);
  const p1 = await api('POST', '/patients', { full_name: 'Ravi Kumar', mobile: '9812345670', gender: 'male', age: 35, allergies: 'Penicillin', from_appointment_id: ids.booking });
  assert.equal(p1.status, 201);
  assert.equal(p1.data.patient_code, `SSDC-${year}-0001`);
  assert.equal(p1.data.age, 35);
  ids.p1 = p1.data.id;
  const appt = await api('GET', `/appointments/${ids.booking}`);
  assert.equal(appt.data.patient_id, ids.p1);

  const sameName = await api('POST', '/patients', { full_name: 'ravi kumar', mobile: '9812345670', age: 35 });
  assert.equal(sameName.status, 409);
  assert.equal(sameName.data.data.duplicate, true);
  const shared = await api('POST', '/patients', { full_name: 'Sita Kumari', mobile: '9812345670', age: 31 });
  assert.equal(shared.status, 409);
  assert.equal(shared.data.data.sharedMobile, true);
  const p2 = await api('POST', '/patients', { full_name: 'Sita Kumari', mobile: '9812345670', age: 31, confirm_shared_mobile: true });
  assert.equal(p2.status, 201);
  assert.equal(p2.data.patient_code, `SSDC-${year}-0002`);
  assert.equal(p2.data.shared_mobile, true);

  assert.equal((await api('DELETE', `/patients/${p2.data.id}`)).status, 200);
  const p3 = await api('POST', '/patients', { full_name: 'Amit Singh', mobile: '9811122233', age: 42 });
  assert.equal(p3.data.patient_code, `SSDC-${year}-0003`); // 0002 is not reused
  ids.p3 = p3.data.id;

  const search = await api('GET', `/patients?search=SDC-${year}-0003`);
  assert.equal(search.data.total, 1);
  assert.equal((await api('GET', '/patients?search=98111')).data.rows[0].full_name, 'Amit Singh');
  // Uniqueness is also enforced by the database itself
  await assert.rejects(db.query(`INSERT INTO patients (patient_code, full_name, mobile) VALUES ($1,'X','9000000000')`, [`SSDC-${year}-0001`]));
});

test('appointments: no confirmation step, reschedule, follow-ups, double-booking', async () => {
  assert.equal((await api('GET', `/appointments/${ids.booking}`)).data.status, 'scheduled');
  const resched = await api('POST', `/appointments/${ids.booking}/reschedule`, { appointment_date: D2, appointment_time: '17:00', note: 'Patient request' });
  assert.equal(resched.status, 200);
  assert.equal(resched.data.appointment_date, D2);
  assert.equal(resched.data.tracking, 'upcoming');
  ids.resched = resched.data.id;
  assert.equal((await api('GET', `/appointments/${ids.booking}`)).data.status, 'rescheduled');

  const clash = await api('POST', '/appointments', { patient_id: ids.p3, appointment_date: D2, appointment_time: '17:00', treatment: 'Scaling' });
  assert.equal(clash.status, 409);
  const off = await api('POST', '/appointments', { patient_id: ids.p3, appointment_date: D2, appointment_time: '14:00' });
  assert.equal(off.status, 400);
  const a = await api('POST', '/appointments', { patient_id: ids.p3, appointment_date: D2, appointment_time: '17:30', treatment: 'Dental Crowns' });
  assert.equal(a.status, 201);
  assert.equal(a.data.patient_code.startsWith('SSDC-'), true);
  assert.equal(a.data.status, 'scheduled');

  // Record a visit that happened today (if today is a working day, else skip the visited part)
  const fu = await api('PATCH', `/appointments/${ids.resched}/status`, { status: 'cancelled', note: 'Patient travelling' });
  assert.equal(fu.data.appointment.status, 'cancelled');

  const cal = await api('GET', `/appointments/calendar?from=${D1}&to=${D2}`);
  assert.ok(cal.data.length >= 2);
  const views = await api('GET', '/appointments?view=upcoming');
  assert.ok(views.data.rows.every((r) => r.appointment_date > today()));
});

test('treatments: next visit creates a follow-up appointment', async () => {
  const t = await api('POST', '/treatments', {
    patient_id: ids.p1,
    treatment_name: 'Root Canal Treatment (RCT)',
    tooth_number: '36',
    estimated_cost: 6000,
    next_visit_date: D1,
    clinical_notes: 'Access opening done',
    medications: [{ medicine_name: 'Amoxicillin 500mg', dosage: '1 tab', frequency: 'Thrice daily', duration: '5 days' }],
  });
  assert.equal(t.status, 201);
  assert.ok(t.data.followUp);
  assert.equal(t.data.followUp.status, 'follow_up');
  assert.equal(t.data.followUp.appointment_date, D1);
  const prof = await api('GET', `/patients/${ids.p1}`);
  assert.equal(prof.data.nextVisit, D1);
  assert.equal(prof.data.medications.length, 1);
  assert.ok(prof.data.timeline.length >= 3);
});

test('billing and payments: totals, partial, overpay guard, advance, refund, analytics', async () => {
  // Update 5: treatment names on a bill come from the billing catalog (the dropdown), so add the ones this test bills.
  for (const name of ['Root Canal Treatment', 'X-Ray']) await api('POST', '/billing-catalog', { kind: 'treatment', name });
  const inv = await api('POST', '/invoices', {
    patient_id: ids.p1,
    due_date: addDays(today(), 10),
    additional_charges: 200,
    items: [
      { treatment_name: 'Root Canal Treatment', tooth_number: '36', quantity: 1, rate: 6000, discount: 500 },
      { treatment_name: 'X-Ray', quantity: 2, rate: 250 },
    ],
    medications: [{ medicine_name: 'Ibuprofen 400mg', dosage: '1 tab', frequency: 'SOS', duration: '3 days', quantity: 6, unit_price: 50 }],
    payment: { amount: 2000, method: 'upi', reference: 'UPI123' },
  });
  assert.equal(inv.status, 201);
  assert.equal(inv.data.subtotal, 6500);
  assert.equal(inv.data.discount_total, 500);
  assert.equal(inv.data.medicine_total, 300);
  assert.equal(inv.data.total, 6500);
  assert.equal(inv.data.amount_paid, 2000);
  assert.equal(inv.data.status, 'partial');
  assert.match(inv.data.invoice_number, /^INV-\d{4}-00001$/);
  ids.inv = inv.data.id;

  const over = await api('POST', '/payments', { patient_id: ids.p1, invoice_id: ids.inv, amount: 5000, method: 'cash' });
  assert.equal(over.status, 400);
  const rest = await api('POST', '/payments', { patient_id: ids.p1, invoice_id: ids.inv, amount: 4500, method: 'cash' });
  assert.equal(rest.status, 201);
  assert.match(rest.data.receipt_number, /^RCPT-/);
  assert.equal((await api('GET', `/invoices/${ids.inv}`)).data.status, 'paid');
  const adv = await api('POST', '/payments', { patient_id: ids.p3, amount: 1000, method: 'credit_card' });
  assert.equal(adv.data.is_advance, true);

  const sum1 = await api('GET', '/payments/summary');
  assert.equal(sum1.data.totals.total_received, 7500);
  assert.equal(sum1.data.totals.today, 7500);
  assert.equal(sum1.data.totals.cash, 4500);
  assert.equal(sum1.data.totals.upi, 2000);
  assert.equal(sum1.data.totals.card, 1000);
  assert.equal(sum1.data.totals.advance, 1000);

  const refund = await api('POST', `/payments/${rest.data.id}/reverse`, { type: 'refunded', reason: 'Duplicate charge' });
  assert.equal(refund.data.status, 'refunded');
  assert.equal((await api('GET', `/invoices/${ids.inv}`)).data.status, 'partial');
  const sum2 = await api('GET', '/payments/summary');
  assert.equal(sum2.data.totals.total_received, 3000);
  assert.equal(sum2.data.totals.outstanding, 4500);
  const detail = await api('GET', `/payments/${rest.data.id}`);
  assert.ok(detail.data.audit.some((x) => x.action === 'refund'));

  const outstanding = await api('GET', '/invoices?outstanding=1');
  assert.equal(outstanding.data.rows.length, 1);
  assert.equal(outstanding.data.rows[0].balance, 4500);
  const pt = await api('GET', `/patients?balance=outstanding`);
  assert.equal(pt.data.rows[0].outstanding, 4500);
});

test('dashboard, notifications, reports, exports and PDFs', async () => {
  const d = await api('GET', '/dashboard');
  assert.equal(d.status, 200);
  assert.equal(d.data.stats.total_patients, 2);
  // Operational only: no revenue or chart data on the main dashboard.
  assert.equal(d.data.stats.total_revenue, undefined);
  assert.equal(d.data.charts, undefined);
  assert.equal(d.data.finance.today_collection, 3000);
  assert.equal(d.data.finance.outstanding_balance, 4500);
  assert.ok(Array.isArray(d.data.lists.activity) && d.data.lists.activity.length > 0);

  assert.equal((await api('POST', '/notifications/process')).status, 200);
  const n = await api('GET', '/notifications');
  assert.ok(n.data.unread > 0);
  assert.ok(n.data.rows.some((x) => x.type === 'new_booking'));
  await api('POST', `/notifications/${n.data.rows[0].id}/read`);
  assert.equal((await api('GET', '/notifications/unread-count')).data.unread, n.data.unread - 1);

  for (const type of ['patients', 'patient-registrations', 'appointments', 'missed', 'followups', 'treatments', 'transactions', 'daily-collection', 'monthly-collection', 'revenue', 'payment-methods', 'billing-categories', 'outstanding']) {
    const json = await api('GET', `/reports/${type}`);
    assert.equal(json.status, 200, type);
    const x = await api('GET', `/reports/${type}?format=xlsx`);
    assert.equal(x.status, 200, type);
    assert.match(x.type, /spreadsheetml/);
    assert.ok(x.data.byteLength > 2000, type);
  }
  const sel = await api('GET', `/reports/patients?ids=${ids.p1}`);
  assert.equal(sel.data[0].totalRows, 1);

  for (const url of [`/invoices/${ids.inv}/pdf`, `/payments/1/receipt.pdf`, `/patients/${ids.p1}/record.pdf`, '/invoices/outstanding/statement.pdf']) {
    const p = await api('GET', url);
    assert.equal(p.status, 200, url);
    assert.equal(p.type, 'application/pdf');
    assert.equal(Buffer.from(p.data).subarray(0, 4).toString(), '%PDF');
  }
});

test('overdue processing marks missed appointments and raises notifications', async () => {
  const past = addDays(today(), -3);
  const row = await db.one(
    `INSERT INTO appointments (patient_id, patient_name, mobile, appointment_date, appointment_time, status, is_follow_up) VALUES ($1,'Amit Singh','9811122233',$2,'10:00','follow_up',TRUE) RETURNING id`,
    [ids.p3, past],
  );
  await api('POST', '/notifications/process');
  assert.equal((await api('GET', `/appointments/${row.id}`)).data.status, 'overdue');
  const n = await api('GET', '/notifications?type=follow_up_missed');
  assert.equal(n.data.rows.length, 1);
  await api('POST', '/notifications/process'); // idempotent
  assert.equal((await api('GET', '/notifications?type=follow_up_missed')).data.rows.length, 1);
  const missed = await api('GET', '/appointments?view=missed');
  assert.ok(missed.data.rows.some((r) => r.id === row.id));
  const d = await api('GET', '/dashboard');
  assert.equal(d.data.stats.follow_up_patients, 2); // Amit (missed) + Ravi (due within 7 days)
});

test('staff role cannot refund, change settings or use the admin portal', async () => {
  const u = await api('POST', '/auth/users', { name: 'Front Desk', email: 'desk@test.local', role: 'staff', password: 'desk-pass-123' });
  assert.equal(u.status, 201);
  const adminPortal = await api('POST', '/auth/login', { email: 'desk@test.local', password: 'desk-pass-123', portal: 'admin' }, 'staff');
  assert.equal(adminPortal.status, 403);
  assert.equal((await api('POST', '/auth/login', { email: 'desk@test.local', password: 'desk-pass-123', portal: 'staff' }, 'staff')).status, 200);
  assert.equal((await api('GET', '/patients', null, 'staff')).status, 200);
  assert.equal((await api('POST', '/payments/1/reverse', { type: 'refunded', reason: 'test' }, 'staff')).status, 403);
  assert.equal((await api('PUT', '/admin/settings/clinic', { name: 'X' }, 'staff')).status, 403);
  assert.equal((await api('DELETE', `/patients/${ids.p3}`, null, 'staff')).status, 403);
});

test('admin can change clinic hours and bookings follow them', async () => {
  const s = await api('GET', '/admin/settings');
  const hours = structuredClone(s.data.hours);
  hours.days[String(weekday(D1))] = { open: false, note: 'Closed for maintenance', sessions: [] };
  assert.equal((await api('PUT', '/admin/settings/hours', hours)).status, 200);
  const a = await api('GET', `/public/availability?date=${D1}`, null, 'anon');
  assert.equal(a.data.open, false);
  const b = await api('POST', '/public/appointments', { name: 'Late Booker', mobile: '9811100000', treatment: 'Tooth Extraction', date: D1, time: '11:00' }, 'anon');
  assert.equal(b.status, 400);
});
