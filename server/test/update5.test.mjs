// Tests for Update 5 (Dec 2026): one consolidated invoice subtotal after the Medicine section, no Payment Due Date on
// invoices, billing dropdowns filled from the database (billing catalog), 10-minute appointment slots enforced by the
// API, and no exports for staff (enforced by the API). Runs against a throwaway embedded database; nothing leaves this machine.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssdc-test5-'));
process.env.PGLITE_DIR = dir;
process.env.DATABASE_URL = '';
process.env.ADMIN_EMAIL = 'owner5@test.local';
process.env.ADMIN_PASSWORD = 'owner-pass-123';
process.env.SMS_PROVIDER = 'log';
process.env.NODE_ENV = 'test';
for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM_EMAIL', 'SMTP_FROM_NAME', 'GOOGLE_PLACES_API_KEY', 'GOOGLE_PLACE_ID']) process.env[k] = '';

const { createApp } = await import('../src/createApp.js');
const { db } = await import('../src/db/index.js');
const { seedCatalog } = await import('../src/services/catalog.js');
const { invoiceTotals } = await import('../src/services/pdf.js');
const { slotsForDate } = await import('../src/services/hours.js');
const { today, addDays, weekday } = await import('../src/services/time.js');
const { getSetting } = await import('../src/services/settings.js');

let server;
let base;
const jar = {};
async function api(method, url, body, who = 'admin', headers = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(jar[who] ? { Cookie: jar[who] } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = res.headers.get('set-cookie');
  if (set) jar[who] = set.split(';')[0];
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data, headers: res.headers };
}
const login = (email, password, portal, who) => api('POST', '/auth/login', { email, password, portal }, who);

/** Text drawn in a PDFKit document: inflates every content stream and decodes the hex strings of each TJ operator. */
function pdfText(buf) {
  const src = buf.toString('latin1');
  const out = [];
  const re = /stream\r?\n/g;
  let m;
  while ((m = re.exec(src))) {
    const start = m.index + m[0].length;
    const end = src.indexOf('endstream', start);
    if (end < 0) break;
    let body;
    try {
      body = zlib.inflateSync(Buffer.from(src.slice(start, end), 'latin1')).toString('latin1');
    } catch {
      continue;
    }
    for (const tj of body.matchAll(/\[(.*?)\]\s*TJ/g)) {
      out.push([...tj[1].matchAll(/<([0-9a-fA-F]*)>/g)].map((h) => Buffer.from(h[1], 'hex').toString('latin1')).join(''));
    }
  }
  return out.join('\n');
}

/** A future date the clinic is open (Monday is closed by default). */
function openDate(daysAhead = 3) {
  let d = addDays(today(), daysAhead);
  while (weekday(d) === 1) d = addDays(d, 1);
  return d;
}

const ids = {};
before(async () => {
  const app = await createApp();
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
  assert.equal((await login('owner5@test.local', 'owner-pass-123', 'admin', 'admin')).status, 200);
  assert.equal((await api('POST', '/auth/users', { name: 'Desk', email: 'desk5@test.local', role: 'staff', password: 'desk-pass-123' })).status, 201);
  assert.equal((await login('desk5@test.local', 'desk-pass-123', 'staff', 'staff')).status, 200);
  const p = await api('POST', '/patients', { full_name: 'Catalog Patient', mobile: '9812312312', age: 35, gender: 'female' });
  assert.equal(p.status, 201, JSON.stringify(p.data));
  ids.p = p.data.id;
});

after(async () => {
  server?.close();
  await db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

/* ---------------- Billing catalog (dropdowns) ---------------- */

test('A. the billing catalog is filled from the database and readable by admin and staff', async () => {
  for (const who of ['admin', 'staff']) {
    const r = await api('GET', '/billing-catalog', null, who);
    assert.equal(r.status, 200);
    assert.ok(r.data.some((i) => i.kind === 'treatment' && i.name === 'Check-up'));
    assert.ok(r.data.some((i) => i.kind === 'expense' && i.name === 'X-ray Charges'));
    assert.ok(!r.data.some((i) => i.name === 'Other'), 'the vague "Other" option is not carried over');
  }
  const onlyExpenses = await api('GET', '/billing-catalog?kind=expense', null, 'staff');
  assert.ok(onlyExpenses.data.length > 0 && onlyExpenses.data.every((i) => i.kind === 'expense'));
  const search = await api('GET', '/billing-catalog?search=x-ray', null, 'staff');
  assert.ok(search.data.length >= 1 && search.data.every((i) => /x-ray/i.test(i.name)));
  assert.equal((await api('GET', '/billing-catalog', null, 'anon')).status, 401);
});

test('B. only the admin manages the catalog; names are unique (any case); hidden items leave the dropdown', async () => {
  const staffAdd = await api('POST', '/billing-catalog', { kind: 'treatment', name: 'Staff Item', rate: 10 }, 'staff');
  assert.equal(staffAdd.status, 403);
  const add = await api('POST', '/billing-catalog', { kind: 'treatment', name: 'Composite Filling', description: 'Tooth-coloured filling', rate: 1500 });
  assert.equal(add.status, 201, JSON.stringify(add.data));
  assert.equal(add.data.rate, 1500);
  ids.filling = add.data.id;
  const dup = await api('POST', '/billing-catalog', { kind: 'treatment', name: '  composite filling ' });
  assert.equal(dup.status, 409);
  const exp = await api('POST', '/billing-catalog', { kind: 'expense', name: 'Impression Material', description: 'Alginate', rate: 250 });
  assert.equal(exp.status, 201);
  const sameNameOtherKind = await api('POST', '/billing-catalog', { kind: 'expense', name: 'Composite Filling' });
  assert.equal(sameNameOtherKind.status, 201, 'the same name may exist once per kind');
  const bad = await api('POST', '/billing-catalog', { kind: 'treatment', name: 'X', rate: -5 });
  assert.equal(bad.status, 400);
  const staffEdit = await api('PUT', `/billing-catalog/${ids.filling}`, { name: 'Changed', rate: 1 }, 'staff');
  assert.equal(staffEdit.status, 403);
  const hide = await api('POST', '/billing-catalog', { kind: 'treatment', name: 'Retired Procedure', rate: 999 });
  ids.retired = hide.data.id;
  assert.equal((await api('PUT', `/billing-catalog/${ids.retired}`, { name: 'Retired Procedure', rate: 999, active: false })).status, 200);
  assert.ok(!(await api('GET', '/billing-catalog', null, 'staff')).data.some((i) => i.id === ids.retired), 'hidden from staff');
  assert.ok((await api('GET', '/billing-catalog?all=1', null, 'admin')).data.some((i) => i.id === ids.retired), 'admin still sees it with all=1');
  assert.ok(!(await api('GET', '/billing-catalog?all=1', null, 'staff')).data.some((i) => i.id === ids.retired), 'staff cannot list hidden items');
});

test('C. bills accept only catalog names (any case, stored in the catalog spelling); history-linked treatments stay allowed', async () => {
  const unknown = await api('POST', '/invoices', { patient_id: ids.p, items: [{ treatment_name: 'Made Up Treatment', quantity: 1, rate: 100 }] }, 'staff');
  assert.equal(unknown.status, 400);
  assert.ok(unknown.data.fields['items.0.treatment_name']);
  const unknownExp = await api('POST', '/invoices', { patient_id: ids.p, expenses: [{ expense_name: 'Random Lab', quantity: 1, unit_price: 100 }] }, 'staff');
  assert.equal(unknownExp.status, 400);
  assert.ok(unknownExp.data.fields['expenses.0.expense_name']);
  const hidden = await api('POST', '/invoices', { patient_id: ids.p, items: [{ treatment_name: 'Retired Procedure', quantity: 1, rate: 100 }] }, 'staff');
  assert.equal(hidden.status, 400, 'a hidden item cannot be put on a new bill');

  const t = await api('POST', '/treatments', { patient_id: ids.p, treatment_name: 'Free Text History Treatment', estimated_cost: 700, status: 'completed' }, 'staff');
  assert.equal(t.status, 201, JSON.stringify(t.data));
  const inv = await api(
    'POST',
    '/invoices',
    {
      patient_id: ids.p,
      items: [{ treatment_id: t.data.treatment.id, treatment_name: 'x', rate: 1 }, { treatment_name: 'composite FILLING', description: 'Tooth-coloured filling', quantity: 2, rate: 1500 }],
      expenses: [{ expense_name: 'impression material', quantity: 3, unit_price: 250 }],
    },
    'staff',
  );
  assert.equal(inv.status, 201, JSON.stringify(inv.data));
  assert.equal(inv.data.items[0].treatment_name, 'Free Text History Treatment', 'linked to treatment history, not checked against the catalog');
  assert.equal(inv.data.items[1].treatment_name, 'Composite Filling', 'stored in the catalog spelling');
  assert.equal(inv.data.expenses[0].expense_name, 'Impression Material');
  assert.equal(inv.data.items[1].amount, 3000, 'quantity × rate');
  assert.equal(inv.data.expenses[0].amount, 750);
  ids.inv = inv.data.id;

  // The admin renames the catalog item later: the old bill can still be edited with the name it already has.
  assert.equal((await api('PUT', `/billing-catalog/${ids.filling}`, { name: 'Composite Filling (Class II)', rate: 1600 })).status, 200);
  const cur = inv.data;
  const edit = await api('PUT', `/invoices/${ids.inv}`, {
    patient_id: ids.p,
    items: cur.items.map((i) => ({ treatment_id: i.treatment_id, treatment_name: i.treatment_name, description: i.description, quantity: i.quantity, rate: i.rate })),
    expenses: cur.expenses.map((e) => ({ expense_name: e.expense_name, quantity: e.quantity, unit_price: e.unit_price })),
  }, 'staff');
  assert.equal(edit.status, 200, JSON.stringify(edit.data));
  assert.equal(edit.data.items[1].treatment_name, 'Composite Filling');
});

test('D. the catalog is seeded once from existing treatment and expense records, with their latest rate', async () => {
  await db.query(`INSERT INTO patient_treatments (patient_id, treatment_name, estimated_cost) VALUES ($1, 'Pulpotomy', 2200)`, [ids.p]);
  await db.query(`DELETE FROM billing_catalog WHERE lower(name) = 'impression material'`);
  await db.query(`DELETE FROM settings WHERE key = 'migration_update5_catalog'`);
  await seedCatalog();
  const rows = await db.many('SELECT * FROM billing_catalog');
  const pulp = rows.find((r) => r.name === 'Pulpotomy');
  assert.ok(pulp, 'a treatment name from the history is added');
  assert.equal(Number(pulp.rate), 2200);
  const imp = rows.find((r) => r.kind === 'expense' && r.name === 'Impression Material');
  assert.ok(imp, 'an expense name already billed is added');
  assert.equal(Number(imp.rate), 250);
  assert.equal(rows.filter((r) => r.kind === 'treatment' && r.name.toLowerCase() === 'free text history treatment').length, 1);
  // Runs only once.
  await db.query(`INSERT INTO patient_treatments (patient_id, treatment_name, estimated_cost) VALUES ($1, 'Later Name', 1)`, [ids.p]);
  await seedCatalog();
  assert.equal((await db.many(`SELECT 1 FROM billing_catalog WHERE name = 'Later Name'`)).length, 0);
});

/* ---------------- Invoice: consolidated subtotal, no due date ---------------- */

test('E. one consolidated subtotal (treatments + medicines + other expenses); discount and payable stay correct', async () => {
  const inv = await api(
    'POST',
    '/invoices',
    {
      patient_id: ids.p,
      due_date: addDays(today(), 7),
      items: [{ treatment_name: 'Check-up', quantity: 1, rate: 500 }],
      medications: [{ medicine_name: 'Amoxicillin 500mg', instructions: 'After food', quantity: 10, unit_price: 12 }],
      expenses: [{ expense_name: 'X-ray Charges', quantity: 2, unit_price: 150 }],
      discount_type: 'percent',
      discount_value: 10,
      payment: { amount: 400, method: 'cash' },
    },
    'staff',
  );
  assert.equal(inv.status, 201, JSON.stringify(inv.data));
  const t = invoiceTotals(inv.data);
  assert.equal(t.treatmentSubtotal, 500);
  assert.equal(t.medicineSubtotal, 120);
  assert.equal(t.otherExpensesSubtotal, 300);
  assert.equal(t.subtotal, 920);
  assert.equal(t.discountAmount, 92);
  assert.equal(t.grandTotal, 828);
  assert.equal(inv.data.total, 828);
  assert.equal(inv.data.balance, 428);
  assert.equal(inv.data.status, 'partial');
  assert.equal(inv.data.due_date, null, 'a due date sent by an old client is not stored');
  ids.inv2 = inv.data.id;

  const pdf = await api('GET', `/invoices/${ids.inv2}/pdf`, null, 'staff');
  assert.equal(pdf.status, 200);
  const text = pdfText(pdf.data);
  // After the Medicine section: each section's subtotal on its own line, then the grand total of the subtotals.
  const iT = text.indexOf('Treatment Subtotal');
  const iM = text.indexOf('Medicine Subtotal');
  const iE = text.indexOf('Other Expenses Subtotal');
  const iG = text.indexOf('Grand Total\n');
  assert.ok(iT >= 0 && iT < iM && iM < iE && iE < iG, `subtotal lines in order: ${iT} ${iM} ${iE} ${iG}`);
  for (const amount of ['Rs. 500.00', 'Rs. 120.00', 'Rs. 300.00', 'Rs. 920.00']) assert.ok(text.includes(amount), amount);
  assert.equal(text.split('Treatment Subtotal').length - 1, 1, 'printed once (not after each section)');
  assert.ok(!/all subtotals/i.test(text), 'no "Grand total (all subtotals)" row in the summary');
  for (const label of ['Final Payable Amount', 'Amount Received', 'Outstanding Balance']) assert.ok(text.includes(label), label);
  assert.ok(!/payment due|due date/i.test(text), 'no Payment Due Date on the invoice');
  // The consolidated subtotal is printed right after the Medicine section, before the discount and payable lines.
  const iMed = text.indexOf('Other Medicines');
  const iSub = iT;
  const iPay = text.indexOf('Final Payable Amount');
  assert.ok(iMed >= 0 && iMed < iSub && iSub < iPay, `order: medicines ${iMed}, subtotal ${iSub}, payable ${iPay}`);
  assert.ok(text.includes('Amoxicillin 500mg') && text.includes('X-ray Charges') && text.includes('Check-up'), 'no line details removed');
});

test('F. Payment Due Date is gone from the outstanding statement and report; balances unchanged', async () => {
  const report = await api('GET', '/reports/outstanding', null, 'admin');
  assert.equal(report.status, 200);
  assert.ok(!report.data[0].columns.some((c) => /due/i.test(c.header)));
  assert.ok(report.data[0].rows.some((r) => r.invoice_number && Number(r.balance) === 428));
  const st = await api('GET', '/invoices/outstanding/statement.pdf', null, 'admin');
  assert.equal(st.status, 200);
  assert.ok(!/due date/i.test(pdfText(st.data)));
  const list = await api('GET', '/invoices?outstanding=1', null, 'staff');
  assert.equal(list.status, 200);
  assert.ok(list.data.rows.some((r) => r.id === ids.inv2 && Number(r.balance) === 428));
});

/* ---------------- 10-minute appointment slots ---------------- */

test('G. appointment slots are exactly 10 minutes apart within clinic hours', async () => {
  const hours = await getSetting('hours');
  assert.equal(hours.slotMinutes, 10);
  const d = openDate();
  const { slots } = slotsForDate(hours, d);
  assert.equal(slots[0], '10:00');
  assert.deepEqual(slots.slice(0, 7), ['10:00', '10:10', '10:20', '10:30', '10:40', '10:50', '11:00']);
  assert.equal(slots.at(-1), '20:50', 'last slot ends at closing time (21:00)');
  assert.ok(!slots.includes('13:30') && slots.includes('13:20'), 'morning session ends at 13:30');
  assert.ok(slots.every((s) => Number(s.slice(3)) % 10 === 0));
  // A session starting off the grid starts at the next 10-minute mark.
  const custom = { ...hours, days: { ...hours.days, [weekday(d)]: { open: true, sessions: [{ start: '09:05', end: '09:40' }] } } };
  assert.deepEqual(slotsForDate(custom, d).slots, ['09:10', '09:20', '09:30']);
  const av = await api('GET', `/appointments/availability?date=${d}`, null, 'staff');
  assert.equal(av.status, 200);
  assert.equal(av.data.slots[1].time, '10:10');
  const pub = await api('GET', `/public/availability?date=${d}`, null, 'anon');
  assert.equal(pub.data.slots[1].time, '10:10', 'the website uses the same interval');
  // Saving the hours with another slot length keeps 10 minutes.
  const save = await api('PUT', '/admin/settings/hours', { ...hours, slotMinutes: 30 });
  assert.equal(save.status, 200, JSON.stringify(save.data));
  assert.equal((await getSetting('hours')).slotMinutes, 10);
});

test('H. times off the 10-minute grid are refused by the API; valid times save and conflicts are still caught', async () => {
  const d = openDate(4);
  for (const who of ['admin', 'staff']) {
    const bad = await api('POST', '/appointments', { patient_id: ids.p, appointment_date: d, appointment_time: '10:05', send_sms: false }, who);
    assert.equal(bad.status, 400, `${who}: ${JSON.stringify(bad.data)}`);
    assert.match(bad.data.error, /10-minute/);
  }
  const ok = await api('POST', '/appointments', { patient_id: ids.p, appointment_date: d, appointment_time: '10:10', send_sms: false }, 'staff');
  assert.equal(ok.status, 201, JSON.stringify(ok.data));
  assert.equal(String(ok.data.appointment_time).slice(0, 5), '10:10', 'saved and returned as 10:10');
  const again = await api('GET', `/appointments/${ok.data.id}`, null, 'admin');
  assert.equal(String(again.data.appointment_time).slice(0, 5), '10:10');
  const clash = await api('POST', '/appointments', { patient_name: 'Walk In', mobile: '9876501234', appointment_date: d, appointment_time: '10:10', send_sms: false }, 'admin');
  assert.equal(clash.status, 409, 'double booking the same slot is still refused');
  const av = await api('GET', `/appointments/availability?date=${d}`, null, 'staff');
  assert.equal(av.data.slots.find((s) => s.time === '10:10').available, false);
  assert.equal(av.data.slots.find((s) => s.time === '10:20').available, true);
  const resBad = await api('POST', `/appointments/${ok.data.id}/reschedule`, { appointment_date: d, appointment_time: '11:15', send_sms: false }, 'staff');
  assert.equal(resBad.status, 400);
  const resOk = await api('POST', `/appointments/${ok.data.id}/reschedule`, { appointment_date: d, appointment_time: '11:20', send_sms: false }, 'staff');
  assert.equal(resOk.status, 200, JSON.stringify(resOk.data));
  const outside = await api('POST', '/appointments', { patient_id: ids.p, appointment_date: d, appointment_time: '14:00', send_sms: false }, 'staff');
  assert.equal(outside.status, 400, 'clinic hours are still enforced');
  const web = await api('POST', '/public/appointments', { name: 'Web Patient', mobile: '9811122233', treatment: 'Check-up', date: d, time: '17:25' }, 'anon', { 'X-Forwarded-For': '10.9.9.9' });
  assert.equal(web.status, 400);
  const fu = await api('PATCH', `/appointments/${resOk.data.id}/status`, { status: 'cancelled', next_visit_date: openDate(6), next_visit_time: '10:15', send_sms: false }, 'staff');
  assert.equal(fu.status, 400, 'follow-up times are checked too');
});

/* ---------------- Staff exports ---------------- */

test('I. staff cannot export: Excel reports, outstanding statement and patient record PDF are admin-only', async () => {
  const urls = [
    '/reports/patients?format=xlsx',
    '/reports/appointments?format=xlsx',
    '/reports/treatments?format=xlsx',
    '/reports/outstanding?format=xlsx',
    `/reports/transactions?format=xlsx&patient_id=${ids.p}`,
    '/invoices/outstanding/statement.pdf',
    `/invoices/outstanding/statement.pdf?patient_id=${ids.p}`,
    `/patients/${ids.p}/record.pdf`,
    `/patients/${ids.p}/record.pdf?download=1`,
    '/admin/backup',
  ];
  for (const u of urls) {
    assert.equal((await api('GET', u, null, 'staff')).status, 403, `staff: ${u}`);
    const a = await api('GET', u, null, 'admin');
    assert.equal(a.status, 200, `admin: ${u}`);
  }
  // Staff keep the on-screen report previews and can still print a patient's own invoice and receipts.
  assert.equal((await api('GET', '/reports/appointments', null, 'staff')).status, 200);
  assert.equal((await api('GET', `/invoices/${ids.inv2}/pdf`, null, 'staff')).status, 200);
});
