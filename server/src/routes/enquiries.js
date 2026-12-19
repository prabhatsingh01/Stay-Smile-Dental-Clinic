import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { requireRole, validate, httpError } from '../middleware/index.js';
import { audit } from '../services/storage.js';
import { notify } from '../services/notifications.js';
import { sendEmail, escapeHtml } from '../services/email.js';
import { getSetting } from '../services/settings.js';
import { today } from '../services/time.js';
import { str, mobile, optEmail, pageQuery } from './schemas.js';

/**
 * Contact Us enquiries.
 *
 * The website form posts to POST /api/public/contact (see submitEnquiry below). Every valid enquiry is saved first,
 * then the admin is emailed. Email problems are recorded on the enquiry and never lose it: it is always visible in
 * the Admin and Staff dashboards under Contact Enquiries.
 *
 * Permissions: admin and staff can list, read, change the status of and reply to enquiries; only admin can delete.
 */

export const ENQUIRY_STATUSES = ['new', 'in_progress', 'resolved'];
const DUPLICATE_MINUTES = 15;
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

export const contactSchema = z.object({
  name: str(100).min(2, 'Please enter your name'),
  phone: mobile,
  email: optEmail,
  subject: str(150).min(2, 'Please enter a subject'),
  message: str(2000).min(10, 'Please write at least a few words (10 characters or more)'),
  // A random id the form makes once per message: a repeated submit (double click, retry) returns the same enquiry.
  client_ref: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().max(64).optional()),
  // Spam traps: a hidden field real visitors never fill, and the time the form was opened (ms since epoch).
  website: z.string().max(0, 'Spam check failed').optional(),
  started_at: z.coerce.number().int().positive().optional(),
});

/** Light content checks against automated spam; real patients are never affected by these. */
function spamReason(b) {
  const links = (`${b.subject} ${b.message}`.match(/https?:\/\/|www\./gi) || []).length;
  if (links > 2) return 'Please remove the links from your message, or call the clinic.';
  if (b.started_at && Date.now() - b.started_at < 2500) return 'Please take a moment to check your message, then send it again.';
  return null;
}

const dashboardLink = (id) => `${config.appUrl.replace(/\/$/, '')}/admin/enquiries?id=${id}`;

/** Emails a new enquiry to the clinic admin (and to staff accounts when that is switched on in Settings). */
async function emailNewEnquiry(e) {
  const clinic = await getSetting('clinic');
  const to = new Set();
  if (clinic.adminEmail) to.add(String(clinic.adminEmail).toLowerCase());
  if (clinic.enquiryNotifyStaff) {
    for (const u of await db.many(`SELECT email FROM users WHERE role = 'staff' AND active`)) to.add(u.email.toLowerCase());
  }
  if (!to.size) return { status: 'skipped', error: 'No admin email is set in Settings → Clinic info.' };
  const link = dashboardLink(e.id);
  const rows = [
    ['Enquiry ID', e.enquiry_code],
    ['Patient name', e.name],
    ['Mobile', e.phone],
    ['Email', e.email || '-'],
    ['Subject', e.subject || '-'],
  ];
  const text = [
    `New Contact Us enquiry on the ${clinic.name} website.`,
    '',
    ...rows.map(([k, v]) => `${k}: ${v}`),
    '',
    'Message:',
    e.message,
    '',
    `Open it in the dashboard: ${link}`,
  ].join('\n');
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;color:#1d2b3a;font-size:14px;line-height:1.5">
    <p style="font-size:16px;font-weight:600;color:#1677c9;margin:0 0 12px">New Contact Us enquiry</p>
    <table style="border-collapse:collapse">${rows
      .map(([k, v]) => `<tr><td style="padding:4px 16px 4px 0;color:#66788a;vertical-align:top">${escapeHtml(k)}</td><td style="padding:4px 0;font-weight:600">${escapeHtml(v)}</td></tr>`)
      .join('')}</table>
    <p style="margin:16px 0 4px;color:#66788a">Message</p>
    <div style="white-space:pre-wrap;border-left:3px solid #1677c9;padding:8px 12px;background:#f3f8fd">${escapeHtml(e.message)}</div>
    <p style="margin-top:18px"><a href="${escapeHtml(link)}" style="background:#1677c9;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;display:inline-block">Open in Admin Dashboard</a></p>
    <p style="color:#66788a;font-size:12px">This alert was sent automatically by the ${escapeHtml(clinic.name)} website.</p>
  </div>`;
  try {
    await sendEmail({
      to: [...to].join(', '),
      ...(e.email ? { replyTo: e.email } : {}),
      subject: `New enquiry ${e.enquiry_code}: ${e.subject || e.name}`.slice(0, 180),
      text,
      html,
    });
    return { status: 'sent', error: null };
  } catch (err) {
    console.warn('[enquiry] email alert failed:', err.message);
    return { status: 'failed', error: String(err.message).slice(0, 500) };
  }
}

/** POST /api/public/contact: validates, de-duplicates, saves, then notifies. */
export async function submitEnquiry(req, res) {
  const b = req.body;
  const spam = spamReason(b);
  if (spam) throw httpError(400, spam);

  // The same form submitted twice, or the same message from the same number within a few minutes.
  const dup = b.client_ref
    ? await db.one('SELECT * FROM contact_messages WHERE client_ref = $1', [b.client_ref])
    : null;
  const recent =
    dup ||
    (await db.one(
      `SELECT * FROM contact_messages WHERE phone = $1 AND message = $2 AND created_at > now() - ($3 || ' minutes')::interval ORDER BY id DESC LIMIT 1`,
      [b.phone, b.message, String(DUPLICATE_MINUTES)],
    ));
  if (recent) {
    return res.status(200).json({ ok: true, duplicate: true, id: recent.enquiry_code, message: `We already have your enquiry (${recent.enquiry_code}). Our team will get back to you soon.` });
  }

  const e = await db.tx(async (q) => {
    const { rows } = await q.query(
      `INSERT INTO contact_messages (name, phone, email, subject, message, status, client_ref, source_ip_hash)
       VALUES ($1,$2,$3,$4,$5,'new',$6,$7) RETURNING *`,
      [b.name, b.phone, b.email, b.subject, b.message, b.client_ref || null, req.ip ? sha(`${req.ip}:${config.jwtSecret}`).slice(0, 32) : null],
    );
    const row = rows[0];
    const code = `ENQ-${today().slice(0, 4)}-${String(row.id).padStart(4, '0')}`;
    await q.query('UPDATE contact_messages SET enquiry_code = $1 WHERE id = $2', [code, row.id]);
    await notify(q, {
      type: 'contact_message',
      title: `New contact enquiry ${code}`,
      message: `${b.name} (${b.phone})${b.subject ? ` · ${b.subject}` : ''}: ${b.message.slice(0, 120)}`,
      priority: 'high',
      dedupeKey: `contact:${row.id}`,
    });
    return { ...row, enquiry_code: code };
  });

  // The enquiry is already saved. A failed or missing email setup is recorded on it and never reaches the patient.
  const mail = await emailNewEnquiry(e).catch((err) => ({ status: 'failed', error: String(err?.message || err).slice(0, 500) }));
  await db.query('UPDATE contact_messages SET notify_status = $1, notify_error = $2 WHERE id = $3', [mail.status, mail.error, e.id]).catch(() => {});

  res.status(201).json({
    ok: true,
    id: e.enquiry_code,
    message: `Thank you, ${b.name.split(' ')[0]}. Your enquiry ${e.enquiry_code} has been received. Our team will get back to you soon.`,
  });
}

/* ---------------- Dashboard API: /api/enquiries (admin and staff) ---------------- */
const r = Router();
const adminOnly = requireRole('admin');
const LIST_COLS = `m.*, u.name AS status_changed_by_name,
  (SELECT COUNT(*)::int FROM contact_replies x WHERE x.message_id = m.id AND x.channel <> 'note') AS reply_count`;

r.get('/', async (req, res) => {
  const { limit, offset, page } = pageQuery(req.query);
  const params = [];
  const where = [];
  const add = (sql, v) => {
    params.push(v);
    where.push(sql.replaceAll('?', `$${params.length}`));
  };
  if (ENQUIRY_STATUSES.includes(req.query.status)) add('m.status = ?', req.query.status);
  if (req.query.from) add('m.created_at >= (?::date)::timestamp AT TIME ZONE \'Asia/Kolkata\'', String(req.query.from).slice(0, 10));
  if (req.query.to) add('m.created_at < ((?::date) + 1)::timestamp AT TIME ZONE \'Asia/Kolkata\'', String(req.query.to).slice(0, 10));
  if (req.query.search) {
    add(
      '(lower(m.name) LIKE ? OR m.phone LIKE ? OR lower(coalesce(m.email,\'\')) LIKE ? OR lower(coalesce(m.subject,\'\')) LIKE ? OR lower(m.message) LIKE ? OR lower(coalesce(m.enquiry_code,\'\')) LIKE ?)',
      `%${String(req.query.search).toLowerCase().slice(0, 100)}%`,
    );
  }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = (await db.one(`SELECT COUNT(*)::int AS n FROM contact_messages m ${w}`, params)).n;
  const rows = await db.many(`SELECT ${LIST_COLS} FROM contact_messages m LEFT JOIN users u ON u.id = m.status_changed_by ${w} ORDER BY m.id DESC LIMIT ${limit} OFFSET ${offset}`, params);
  res.set('Cache-Control', 'no-store');
  res.json({ rows, total, page, limit });
});

/** Counts by status, for the menu badge and the filter chips. */
r.get('/summary', async (_req, res) => {
  const rows = await db.many('SELECT status, COUNT(*)::int AS n FROM contact_messages GROUP BY status');
  const out = { new: 0, in_progress: 0, resolved: 0, total: 0 };
  for (const x of rows) {
    out[x.status] = x.n;
    out.total += x.n;
  }
  res.set('Cache-Control', 'no-store');
  res.json(out);
});

async function loadEnquiry(id) {
  const m = await db.one(`SELECT ${LIST_COLS} FROM contact_messages m LEFT JOIN users u ON u.id = m.status_changed_by WHERE m.id = $1`, [id]);
  if (!m) throw httpError(404, 'Enquiry not found. It may have been deleted.');
  m.replies = await db.many('SELECT c.*, u.name AS created_by_name FROM contact_replies c LEFT JOIN users u ON u.id = c.created_by WHERE c.message_id = $1 ORDER BY c.id', [id]);
  return m;
}

r.get('/:id', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await loadEnquiry(Number(req.params.id)));
});

r.patch('/:id', validate(z.object({ status: z.enum(ENQUIRY_STATUSES) })), async (req, res) => {
  const id = Number(req.params.id);
  const cur = await loadEnquiry(id);
  if (cur.status !== req.body.status) {
    await db.query('UPDATE contact_messages SET status = $1, status_changed_by = $2, updated_at = now() WHERE id = $3', [req.body.status, req.user.id, id]);
    await audit(null, req.user.id, 'status', 'enquiry', id, { code: cur.enquiry_code, from: cur.status, to: req.body.status });
  }
  res.json(await loadEnquiry(id));
});

/**
 * Reply to an enquiry. channel "email" sends the reply to the patient's email address through the clinic's SMTP
 * settings; "phone" records a call made to the patient; "note" is an internal note. An email that fails is
 * recorded as failed and the error is shown, nothing else changes.
 */
r.post(
  '/:id/replies',
  validate(z.object({ channel: z.enum(['email', 'phone', 'note']), body: str(5000).min(2, 'Write the reply first'), status: z.enum(ENQUIRY_STATUSES).optional() })),
  async (req, res) => {
    const id = Number(req.params.id);
    const m = await loadEnquiry(id);
    const { channel, body } = req.body;
    if (channel === 'email') {
      if (!m.email) throw httpError(400, 'This patient did not give an email address. Call them instead and record the call.');
      const clinic = await getSetting('clinic');
      const phones = [clinic.phoneDisplay, clinic.phone2Display].filter(Boolean).join(' / ');
      const subject = `Re: ${m.subject || 'Your enquiry'} [${m.enquiry_code}] - ${clinic.name}`.slice(0, 180);
      const text = [`Dear ${m.name},`, '', body, '', `${clinic.name}`, clinic.address, phones && `Phone: ${phones}`, '', `--- Your message (${m.enquiry_code}) ---`, m.message].filter((x) => x !== false && x != null).join('\n');
      const html = `<div style="font-family:Segoe UI,Arial,sans-serif;color:#1d2b3a;font-size:14px;line-height:1.5">
        <p>Dear ${escapeHtml(m.name)},</p>
        <div style="white-space:pre-wrap">${escapeHtml(body)}</div>
        <p style="color:#66788a;margin-top:18px">${escapeHtml(clinic.name)}<br>${escapeHtml(clinic.address)}${phones ? `<br>Phone: ${escapeHtml(phones)}` : ''}</p>
        <p style="color:#66788a;font-size:12px;border-top:1px solid #d9e6f2;padding-top:8px">Your message (${escapeHtml(m.enquiry_code)}):<br><span style="white-space:pre-wrap">${escapeHtml(m.message)}</span></p>
      </div>`;
      try {
        await sendEmail({ to: m.email, replyTo: clinic.adminEmail || undefined, subject, text, html });
      } catch (err) {
        await db.query('INSERT INTO contact_replies (message_id, channel, body, to_email, status, error, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)', [id, 'email', body, m.email, 'failed', String(err.message).slice(0, 500), req.user.id]);
        throw httpError(err.status || 502, `The reply was not sent: ${err.message}`, { expose: true, data: { enquiry: await loadEnquiry(id) } });
      }
    }
    await db.tx(async (q) => {
      await q.query('INSERT INTO contact_replies (message_id, channel, body, to_email, status, created_by) VALUES ($1,$2,$3,$4,$5,$6)', [id, channel, body, channel === 'email' ? m.email : null, channel === 'email' ? 'sent' : 'logged', req.user.id]);
      // Replying moves a New enquiry to In Progress unless another status was chosen.
      const next = req.body.status || (m.status === 'new' && channel !== 'note' ? 'in_progress' : m.status);
      if (next !== m.status) await q.query('UPDATE contact_messages SET status = $1, status_changed_by = $2, updated_at = now() WHERE id = $3', [next, req.user.id, id]);
      else await q.query('UPDATE contact_messages SET updated_at = now() WHERE id = $1', [id]);
      await audit(q, req.user.id, channel === 'email' ? 'reply_email' : channel === 'phone' ? 'reply_phone' : 'note', 'enquiry', id, { code: m.enquiry_code });
    });
    res.status(201).json(await loadEnquiry(id));
  },
);

r.delete('/:id', adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  const m = await loadEnquiry(id);
  await db.tx(async (q) => {
    await q.query('DELETE FROM contact_messages WHERE id = $1', [id]);
    await audit(q, req.user.id, 'delete', 'enquiry', id, { code: m.enquiry_code, name: m.name, phone: m.phone });
  });
  res.json({ ok: true });
});

export default r;
