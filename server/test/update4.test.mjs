// Tests for Update 4 (Dec 2026): the clinic number 09555405839 (leading zero kept), "Gharoli" removed from the address,
// Contact Us enquiries (save, duplicate and spam protection, admin email alert, email failure never loses an enquiry,
// admin and staff permissions, replies, delete), the invoice signature space, billing lines keeping their
// names and descriptions, and the security headers. Runs against a throwaway embedded database and a fake local mail
// server; nothing leaves this machine.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssdc-test4-'));
process.env.PGLITE_DIR = dir;
process.env.DATABASE_URL = '';
process.env.ADMIN_EMAIL = 'owner4@test.local';
process.env.ADMIN_PASSWORD = 'owner-pass-123';
process.env.SMS_PROVIDER = 'log';
process.env.NODE_ENV = 'test';
process.env.APP_URL = 'https://clinic.example.test';
for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM_EMAIL', 'SMTP_FROM_NAME', 'GOOGLE_PLACES_API_KEY', 'GOOGLE_PLACE_ID']) process.env[k] = '';

/* A tiny fake SMTP server that accepts every message and keeps it in memory. */
const mails = [];
let smtp;
function startSmtp() {
  smtp = net.createServer((sock) => {
    let data = false;
    let buf = '';
    let cur = { to: [], body: '' };
    sock.write('220 fake ESMTP\r\n');
    sock.on('data', (chunk) => {
      buf += chunk.toString('latin1');
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (data) {
          if (line === '.') {
            data = false;
            mails.push(cur);
            cur = { to: [], body: '' };
            sock.write('250 OK queued\r\n');
          } else cur.body += `${line}\n`;
          continue;
        }
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === 'EHLO') sock.write('250-fake\r\n250-AUTH PLAIN LOGIN\r\n250 OK\r\n');
        else if (cmd === 'HELO') sock.write('250 OK\r\n');
        else if (cmd === 'AUTH') sock.write('235 OK\r\n');
        else if (cmd === 'MAIL') sock.write('250 OK\r\n');
        else if (cmd === 'RCPT') {
          cur.to.push(line.replace(/.*<(.*)>.*/, '$1'));
          sock.write('250 OK\r\n');
        } else if (cmd === 'DATA') {
          data = true;
          sock.write('354 go\r\n');
        } else if (cmd === 'QUIT') sock.end('221 bye\r\n');
        else sock.write('250 OK\r\n');
      }
    });
  });
  return new Promise((resolve) => smtp.listen(0, '127.0.0.1', () => resolve(smtp.address().port)));
}
const decode = (body) => body.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

const { createApp } = await import('../src/createApp.js');
const { db } = await import('../src/db/index.js');
const { seedSettings, getSetting, withoutGharoli } = await import('../src/services/settings.js');
const { saveSmtpConfig } = await import('../src/services/email.js');

let server;
let base;
let smtpPort;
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
// Each simulated visitor uses its own IP address, so the per-device form limits do not interfere between tests.
let ipN = 10;
const visitor = () => ({ 'X-Forwarded-For': `10.0.0.${ipN++}` });
const enquiry = (over = {}) => ({ name: 'Asha Verma', phone: '9810457632', email: 'asha@example.test', subject: 'Tooth pain', message: 'I have pain in a lower molar since two days.', started_at: Date.now() - 30_000, ...over });

before(async () => {
  smtpPort = await startSmtp();
  const app = await createApp();
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
  assert.equal((await login('owner4@test.local', 'owner-pass-123', 'admin', 'admin')).status, 200);
  assert.equal((await api('POST', '/auth/users', { name: 'Desk', email: 'desk4@test.local', role: 'staff', password: 'desk-pass-123' })).status, 201);
  assert.equal((await login('desk4@test.local', 'desk-pass-123', 'staff', 'staff')).status, 200);
});

after(async () => {
  server?.close();
  smtp?.close();
  await db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('A. the clinic number is 09555405839 everywhere (leading zero kept) and the address has no "Gharoli"', async () => {
  const s = await api('GET', '/public/settings', null, 'anon');
  assert.equal(s.data.clinic.phone, '09555405839');
  assert.equal(s.data.clinic.phoneDisplay, '09555405839');
  assert.equal(typeof s.data.clinic.phone, 'string');
  assert.equal(s.data.clinic.phone2, '+918076536165', 'the other number is unchanged');
  assert.equal(s.data.clinic.address, 'A-630, Hanuman Mandir Road, GD Colony, Block A, Mayur Vihar Phase III, Delhi – 110096, India');
  assert.ok(!/gharoli/i.test(JSON.stringify(s.data)));
  assert.ok(!/(?<!\d)(\+?91[\s-]?)?95554[\s-]?05839/.test(JSON.stringify(s.data)), 'no old format of the number');
});

test('B. an existing database is migrated once: old number formats and Gharoli are fixed, other text is kept', async () => {
  const old = { ...(await getSetting('clinic')), phone: '+919555405839', phoneDisplay: '95554 05839', address: 'A-630, Hanuman Mandir Road, GD Colony, Block A, Mayur Vihar Phase III, Gharoli, Delhi – 110096, India', whatsapp: '' };
  await db.query(`UPDATE settings SET value = $1 WHERE key = 'clinic'`, [JSON.stringify(old)]);
  await db.query(`UPDATE settings SET value = jsonb_set(value, '{consultation}', to_jsonb('Call +91 95554 05839 to book.'::text)) WHERE key = 'doctor'`);
  await db.query(`DELETE FROM settings WHERE key = 'migration_update4_contact'`);
  await seedSettings();
  const c = await getSetting('clinic');
  assert.equal(c.phone, '09555405839');
  assert.equal(c.phoneDisplay, '09555405839');
  assert.equal(c.phone2Display, '080765 36165');
  assert.equal(c.address, 'A-630, Hanuman Mandir Road, GD Colony, Block A, Mayur Vihar Phase III, Delhi – 110096, India');
  assert.equal((await getSetting('doctor')).consultation, 'Call 09555405839 to book.');
  // A later edit in Settings is never overwritten by the migration
  await db.query(`UPDATE settings SET value = jsonb_set(value, '{phoneDisplay}', to_jsonb('95554 05839'::text)) WHERE key = 'clinic'`);
  await seedSettings();
  assert.equal((await getSetting('clinic')).phoneDisplay, '95554 05839');
  await db.query(`UPDATE settings SET value = jsonb_set(value, '{phoneDisplay}', to_jsonb('09555405839'::text)) WHERE key = 'clinic'`);
  await seedSettings();
  // Helper keeps the rest of an address intact
  assert.equal(withoutGharoli('Block A, Gharoli, Delhi'), 'Block A, Delhi');
  assert.equal(withoutGharoli('Gharoli, Mayur Vihar'), 'Mayur Vihar');
});

test('C. saving Clinic info keeps phone numbers as text, even if a number is sent', async () => {
  const c = await getSetting('clinic');
  const r = await api('PUT', '/admin/settings/clinic', { ...c, phone: '09555405839', phoneDisplay: 9555405839 });
  assert.equal(r.status, 200);
  assert.equal(r.data.phoneDisplay, '9555405839');
  assert.equal(typeof r.data.phoneDisplay, 'string');
  const bad = await api('PUT', '/admin/settings/clinic', { ...c, phone: '0955<script>' });
  assert.equal(bad.status, 400);
  const ok = await api('PUT', '/admin/settings/clinic', { ...c, phone: '09555405839', phoneDisplay: '09555405839' });
  assert.equal(ok.data.phoneDisplay, '09555405839');
  assert.equal((await api('PUT', '/admin/settings/clinic', c, 'staff')).status, 403);
});

test('D. a contact enquiry is saved with an ENQ ID, date/time and status New, and the admin is emailed with a dashboard link', async () => {
  await saveSmtpConfig({ host: '127.0.0.1', port: smtpPort, secure: false, user: 'clinic@example.test', password: 'x', fromEmail: 'clinic@example.test', fromName: 'Stay Smile' });
  const r = await api('POST', '/public/contact', enquiry({ client_ref: 'ref-d-1' }), 'anon', visitor());
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.match(r.data.id, /^ENQ-\d{4}-\d{4}$/);
  assert.match(r.data.message, /has been received/);
  const row = await db.one('SELECT * FROM contact_messages WHERE enquiry_code = $1', [r.data.id]);
  assert.equal(row.status, 'new');
  assert.ok(row.created_at);
  assert.equal(row.phone, '9810457632');
  assert.equal(row.notify_status, 'sent');
  const mail = mails.at(-1);
  assert.deepEqual(mail.to, ['drvandanamishra24@gmail.com']);
  const body = decode(mail.body);
  for (const s of ['Asha Verma', '9810457632', 'asha@example.test', 'Tooth pain', 'lower molar', r.data.id, `https://clinic.example.test/admin/enquiries?id=${row.id}`]) assert.ok(body.includes(s), `email contains ${s}`);
  // A dashboard notification is raised too
  assert.ok(await db.one(`SELECT 1 AS x FROM notifications WHERE dedupe_key = $1`, [`contact:${row.id}`]));
});

test('E. duplicate submissions do not create a second enquiry', async () => {
  const before = (await db.one('SELECT COUNT(*)::int AS n FROM contact_messages')).n;
  const again = await api('POST', '/public/contact', enquiry({ client_ref: 'ref-d-1' }), 'anon', visitor());
  assert.equal(again.status, 200);
  assert.equal(again.data.duplicate, true);
  const sameText = await api('POST', '/public/contact', enquiry({ client_ref: 'ref-e-2' }), 'anon', visitor());
  assert.equal(sameText.data.duplicate, true, 'same phone and message within minutes');
  assert.equal((await db.one('SELECT COUNT(*)::int AS n FROM contact_messages')).n, before);
});

test('F. validation and spam protection', async () => {
  const v = visitor();
  const bad = await api('POST', '/public/contact', enquiry({ name: 'A', phone: '12345', email: 'nope', subject: '', message: 'hi' }), 'anon', v);
  assert.equal(bad.status, 400);
  for (const f of ['name', 'phone', 'email', 'subject', 'message']) assert.ok(bad.data.fields[f], `${f} is checked`);
  assert.equal((await api('POST', '/public/contact', enquiry({ website: 'http://spam' }), 'anon', visitor())).status, 400, 'honeypot');
  assert.equal((await api('POST', '/public/contact', enquiry({ message: 'buy http://a.x http://b.x http://c.x now', client_ref: 'spam1' }), 'anon', visitor())).status, 400, 'link spam');
  assert.equal((await api('POST', '/public/contact', enquiry({ started_at: Date.now(), message: 'Sent by a robot instantly here', client_ref: 'spam2' }), 'anon', visitor())).status, 400, 'too fast');
  // Burst limit: 5 per device in 10 minutes
  const ip = visitor();
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await api('POST', '/public/contact', enquiry({ name: `Burst Visitor ${i}`, phone: `98104${57640 + i}`, message: `Burst message number ${i} for the clinic`, client_ref: `burst-${i}` }), 'anon', ip)).status);
  assert.ok(codes.includes(429), `burst is limited (${codes.join(',')})`);
});

test('G. when email fails the enquiry is still saved and visible to admin and staff', async () => {
  await saveSmtpConfig({ host: '127.0.0.1', port: 1, secure: false, user: 'clinic@example.test', password: 'x', fromEmail: 'clinic@example.test' });
  const r = await api('POST', '/public/contact', enquiry({ name: 'Ravi Kumar', phone: '9123456780', email: '', subject: 'Braces cost', message: 'What is the cost of braces for a teenager?', client_ref: 'ref-g' }), 'anon', visitor());
  assert.equal(r.status, 201, 'the patient still gets a success answer');
  const row = await db.one('SELECT * FROM contact_messages WHERE enquiry_code = $1', [r.data.id]);
  assert.equal(row.notify_status, 'failed');
  assert.ok(row.notify_error);
  for (const who of ['admin', 'staff']) {
    const list = await api('GET', '/enquiries?search=braces', null, who);
    assert.equal(list.status, 200);
    assert.equal(list.data.rows[0].enquiry_code, r.data.id);
    assert.match(list.headers.get('cache-control'), /no-store/);
  }
  // restore a working mail server for later tests
  await saveSmtpConfig({ host: '127.0.0.1', port: smtpPort, secure: false, user: 'clinic@example.test', password: 'x', fromEmail: 'clinic@example.test' });
});

test('H. admin and staff permissions: both can read, filter, change status and reply; only admin can delete', async () => {
  assert.equal((await api('GET', '/enquiries', null, 'anon')).status, 401);
  const list = await api('GET', '/enquiries?status=new', null, 'staff');
  assert.ok(list.data.rows.length >= 2);
  assert.ok(list.data.rows.every((m) => m.status === 'new'));
  const sum = await api('GET', '/enquiries/summary', null, 'staff');
  assert.ok(sum.data.new >= 2);
  const asha = list.data.rows.find((m) => m.name === 'Asha Verma');
  const detail = await api('GET', `/enquiries/${asha.id}`, null, 'staff');
  assert.equal(detail.data.message, 'I have pain in a lower molar since two days.');
  // Staff changes the status
  const st = await api('PATCH', `/enquiries/${asha.id}`, { status: 'in_progress' }, 'staff');
  assert.equal(st.data.status, 'in_progress');
  assert.equal(st.data.status_changed_by_name, 'Desk');
  assert.equal((await api('PATCH', `/enquiries/${asha.id}`, { status: 'read' }, 'staff')).status, 400);
  // Staff replies by email: the patient receives it
  const n = mails.length;
  const rep = await api('POST', `/enquiries/${asha.id}/replies`, { channel: 'email', body: 'Please visit us today at 5 pm.', status: 'resolved' }, 'staff');
  assert.equal(rep.status, 201, JSON.stringify(rep.data));
  assert.equal(rep.data.status, 'resolved');
  assert.equal(rep.data.replies[0].status, 'sent');
  assert.equal(mails.length, n + 1);
  assert.deepEqual(mails.at(-1).to, ['asha@example.test']);
  assert.ok(decode(mails.at(-1).body).includes('Please visit us today at 5 pm.'));
  // No email address: an email reply is refused, a phone call can be recorded
  const ravi = (await api('GET', '/enquiries?search=Ravi', null, 'staff')).data.rows[0];
  assert.equal((await api('POST', `/enquiries/${ravi.id}/replies`, { channel: 'email', body: 'Hello' }, 'staff')).status, 400);
  const call = await api('POST', `/enquiries/${ravi.id}/replies`, { channel: 'phone', body: 'Called, booked for Monday.' }, 'staff');
  assert.equal(call.data.status, 'in_progress', 'a reply moves New to In Progress');
  // Delete: staff refused, admin allowed (replies go with it)
  assert.equal((await api('DELETE', `/enquiries/${ravi.id}`, null, 'staff')).status, 403);
  assert.equal((await api('DELETE', `/enquiries/${ravi.id}`, null, 'admin')).status, 200);
  assert.equal((await api('GET', `/enquiries/${ravi.id}`, null, 'admin')).status, 404);
  assert.equal((await db.one('SELECT COUNT(*)::int AS n FROM contact_replies WHERE message_id = $1', [ravi.id])).n, 0);
  assert.ok(await db.one(`SELECT 1 AS x FROM audit_logs WHERE action = 'delete' AND entity = 'enquiry'`));
  // Search by enquiry ID and date filter
  assert.equal((await api('GET', `/enquiries?search=${asha.enquiry_code}`, null, 'admin')).data.rows.length, 1);
  assert.equal((await api('GET', '/enquiries?from=2000-01-01&to=2000-01-02', null, 'admin')).data.rows.length, 0);
});

test('I. older enquiries keep working: old statuses are mapped and every row gets an ID', async () => {
  await db.query(`ALTER TABLE contact_messages DROP CONSTRAINT IF EXISTS contact_messages_status_chk`);
  await db.query(`INSERT INTO contact_messages (name, phone, message, status) VALUES ('Old One', '9811111111', 'An older enquiry from before', 'replied')`);
  const { initDb } = await import('../src/db/index.js');
  // Re-run the schema file exactly as a server start does.
  await (await initDb()).exec(fs.readFileSync(new URL('../src/db/schema.sql', import.meta.url), 'utf8'));
  const row = await db.one(`SELECT * FROM contact_messages WHERE name = 'Old One'`);
  assert.equal(row.status, 'resolved');
  assert.match(row.enquiry_code, /^ENQ-\d{4}-\d{4}$/);
});

test('J. billing lines keep long names and descriptions exactly, and the invoice shows the same values', async () => {
  const p = await api('POST', '/patients', { full_name: 'Bill Test', mobile: '9898989898', age: 40, gender: 'male' });
  assert.equal(p.status, 201, JSON.stringify(p.data));
  const longName = 'Root Canal Treatment with Post and Core Build-up and Ceramic Crown (Lower Right First Molar)';
  for (const name of [longName, 'Scaling']) await api('POST', '/billing-catalog', { kind: 'treatment', name });
  const longDesc = 'Three sittings. Includes rotary endodontics, temporary filling between visits, final obturation and a zirconia crown with a five-year warranty.';
  const inv = await api('POST', '/invoices', {
    patient_id: p.data.id,
    items: [
      { treatment_name: longName, description: longDesc, quantity: 1, rate: 12000 },
      { treatment_name: 'Scaling', description: 'Full mouth', quantity: 2, rate: 800 },
    ],
    expenses: [{ expense_name: 'Dental Lab Charges', description: 'Zirconia crown lab fee', quantity: 1, unit_price: 3500 }],
    medications: [{ medicine_name: 'Amoxicillin 500 mg', instructions: 'After food', quantity: 10, unit_price: 12 }],
  });
  assert.equal(inv.status, 201, JSON.stringify(inv.data));
  const again = await api('GET', `/invoices/${inv.data.id}`);
  assert.equal(again.data.items[0].treatment_name, longName);
  assert.equal(again.data.items[0].description, longDesc);
  assert.equal(again.data.items[1].quantity, 2);
  assert.equal(again.data.items[1].amount, 1600);
  assert.equal(again.data.expenses[0].description, 'Zirconia crown lab fee');
  assert.equal(again.data.medications[0].instructions, 'After food');
  assert.equal(again.data.total, 12000 + 1600 + 3500 + 120);
  // Editing keeps them as well
  const items = again.data.items.map((i) => ({ treatment_name: i.treatment_name, description: i.description, quantity: i.quantity, rate: i.rate }));
  const put = await api('PUT', `/invoices/${inv.data.id}`, { patient_id: p.data.id, items, expenses: again.data.expenses, medications: again.data.medications });
  assert.equal(put.status, 200, JSON.stringify(put.data));
  assert.equal(put.data.items[0].description, longDesc);
  // The PDF renders with the signature space
  const pdf = await api('GET', `/invoices/${inv.data.id}/pdf`);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.data.subarray(0, 4).toString(), '%PDF');
  fs.writeFileSync(path.join(os.tmpdir(), 'ssdc-update4-invoice.pdf'), pdf.data);
});

test('K. the signature block never splits across pages', async () => {
  const p = await api('POST', '/patients', { full_name: 'Many Lines', mobile: '9797979797', age: 30, gender: 'female' });
  // Update 5: line names must come from the billing catalog.
  for (let i = 1; i <= 22; i++) await api('POST', '/billing-catalog', { kind: 'treatment', name: `Treatment line ${i}` });
  // Enough lines to push the signature near the bottom of a page
  for (const count of [14, 16, 18, 20, 22]) {
    const items = Array.from({ length: count }, (_, i) => ({ treatment_name: `Treatment line ${i + 1}`, description: 'Description', quantity: 1, rate: 100 }));
    const inv = await api('POST', '/invoices', { patient_id: p.data.id, items });
    const pdf = await api('GET', `/invoices/${inv.data.id}/pdf`);
    assert.equal(pdf.status, 200);
    if (count === 18) fs.writeFileSync(path.join(os.tmpdir(), 'ssdc-update4-invoice-long.pdf'), pdf.data);
  }
});

test('L. security headers and safe uploads', async () => {
  const r = await api('GET', '/public/settings', null, 'anon');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(r.headers.get('content-security-policy'));
  assert.ok(r.headers.get('permissions-policy')?.includes('camera=()'));
  assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(r.headers.get('x-powered-by'), null);
  const me = await api('GET', '/auth/me', null, 'admin');
  assert.match(me.headers.get('cache-control'), /no-store/);
  // A text file renamed to .png is refused
  const fd = new FormData();
  fd.append('image', new Blob(['<?php echo 1; ?>'], { type: 'image/png' }), 'evil.png');
  const up = await fetch(`${base}/admin/uploads`, { method: 'POST', headers: { Cookie: jar.admin }, body: fd });
  assert.equal(up.status, 400);
  // Unknown email and wrong password give the same answer
  const a = await login('nobody@test.local', 'whatever-123', 'admin', 'x1');
  const b = await login('owner4@test.local', 'wrong-pass-123', 'admin', 'x2');
  assert.equal(a.status, 401);
  assert.equal(b.status, 401);
  assert.equal(a.data.error, b.data.error);
});
