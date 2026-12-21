import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { requireRole, validate, httpError } from '../middleware/index.js';
import { getAllSettings, setSetting } from '../services/settings.js';
import { upload, storeImage, removeImage, audit } from '../services/storage.js';
import { sendSms } from '../services/sms.js';
import { SMTP_KEY, getSmtpPublic, saveSmtpConfig, verifySmtp, sendEmail } from '../services/email.js';
import { config } from '../config.js';
import { ratingStatus, refreshGoogleRating } from '../services/googleRating.js';
import { today } from '../services/time.js';
import { str, optStr, optDate, pageQuery } from './schemas.js';

const r = Router();
const adminOnly = requireRole('admin');

// ---- Settings
r.get('/settings', async (_req, res) => {
  res.json({ ...(await getAllSettings()), _meta: { smsProvider: config.sms.provider, imageStorage: config.cloudinaryUrl ? 'cloudinary' : 'local', database: db.kind } });
});

const timeStr = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const hoursSchema = z.object({
  // Always 10 minutes since Update 5; any value sent is replaced.
  slotMinutes: z.any().transform(() => 10),
  maxDaysAhead: z.coerce.number().int().min(1).max(365),
  closedDates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).default([]),
  days: z.record(
    z.string().regex(/^[0-6]$/),
    z.object({
      open: z.boolean(),
      note: z.string().max(200).default(''),
      sessions: z.array(z.object({ start: timeStr, end: timeStr })).max(4).refine((s) => s.every((x) => x.start < x.end), 'Each session must end after it starts'),
    }),
  ),
});

// Phone numbers are always stored as text, exactly as typed, so a leading zero (09555405839) can never be lost.
const asText = (v) => (v == null ? '' : String(v));
const phoneText = z.preprocess(asText, z.string().trim().max(20).regex(/^[+\d\s-]*$/, 'Use digits, spaces, + or - only'));
const clinicSchema = z
  .object({
    name: z.preprocess(asText, z.string().trim().min(2, 'Enter the clinic name').max(150)),
    doctor: z.preprocess(asText, z.string().trim().max(100)),
    address: z.preprocess(asText, z.string().trim().max(300)),
    phone: phoneText,
    phoneDisplay: z.preprocess(asText, z.string().trim().max(30)),
    phone2: phoneText.optional(),
    phone2Display: z.preprocess(asText, z.string().trim().max(30)).optional(),
    whatsapp: phoneText.optional(),
    email: z.preprocess(asText, z.union([z.literal(''), z.string().trim().toLowerCase().email('Enter a valid clinic email')])).optional(),
    adminEmail: z.preprocess(asText, z.union([z.literal(''), z.string().trim().toLowerCase().email('Enter a valid admin email')])).optional(),
    enquiryNotifyStaff: z.boolean().optional(),
  })
  .passthrough();

const SETTING_SCHEMAS = {
  clinic: clinicSchema,
  hours: hoursSchema,
  doctors: z.array(str(100).min(2)).min(1),
};

r.put('/settings/:key', adminOnly, async (req, res) => {
  const schema = SETTING_SCHEMAS[req.params.key];
  const value = schema ? schema.parse(req.body) : req.body;
  if (typeof value !== 'object' || value === null) throw httpError(400, 'Invalid settings value');
  await setSetting(req.params.key, value);
  await audit(null, req.user.id, 'update', 'settings', req.params.key);
  res.json(value);
});

// Generic image upload (doctor photo, clinic images). Returns the stored URL.
r.post('/uploads', upload.single('image'), async (req, res) => {
  if (!req.file) throw httpError(400, 'Choose an image to upload.');
  res.status(201).json(await storeImage(req.file));
});

// ---- Gallery
r.get('/gallery', async (_req, res) => res.json(await db.many('SELECT * FROM gallery_images ORDER BY sort_order, id')));

r.post('/gallery', upload.single('image'), async (req, res) => {
  const meta = z.object({ category: z.enum(['interior', 'treatment_rooms', 'equipment', 'doctor', 'other']), caption: optStr(200), url: z.string().url().optional() }).parse(req.body);
  let stored;
  if (req.file) stored = await storeImage(req.file, 'staysmile/gallery');
  else if (meta.url) stored = { url: meta.url, publicId: null };
  else throw httpError(400, 'Choose an image to upload.');
  const row = await db.one('INSERT INTO gallery_images (url, public_id, category, caption, sort_order) VALUES ($1,$2,$3,$4,(SELECT COALESCE(MAX(sort_order),0)+1 FROM gallery_images)) RETURNING *', [stored.url, stored.publicId, meta.category, meta.caption]);
  res.status(201).json(row);
});

r.patch('/gallery/:id', validate(z.object({ category: z.enum(['interior', 'treatment_rooms', 'equipment', 'doctor', 'other']).optional(), caption: optStr(200), sort_order: z.coerce.number().int().optional() })), async (req, res) => {
  const cur = await db.one('SELECT * FROM gallery_images WHERE id = $1', [Number(req.params.id)]);
  if (!cur) throw httpError(404, 'Image not found');
  res.json(await db.one('UPDATE gallery_images SET category = $1, caption = $2, sort_order = $3 WHERE id = $4 RETURNING *', [req.body.category ?? cur.category, req.body.caption === undefined ? cur.caption : req.body.caption, req.body.sort_order ?? cur.sort_order, cur.id]));
});

r.delete('/gallery/:id', async (req, res) => {
  const row = await db.one('DELETE FROM gallery_images WHERE id = $1 RETURNING *', [Number(req.params.id)]);
  if (!row) throw httpError(404, 'Image not found');
  await removeImage(row.public_id);
  res.json({ ok: true });
});

// ---- Testimonials: only entries marked verified AND published appear on the website.
const testimonialSchema = z.object({
  author_name: str(100).min(2),
  rating: z.coerce.number().int().min(1).max(5).nullable().optional(),
  content: str(2000).min(5),
  source: optStr(60),
  source_url: z.preprocess((v) => (v === '' ? null : v), z.string().url().nullable().optional()),
  review_date: optDate,
  verified: z.boolean().default(false),
  published: z.boolean().default(false),
});
r.get('/testimonials', async (_req, res) => res.json(await db.many('SELECT * FROM testimonials ORDER BY id DESC')));
r.post('/testimonials', validate(testimonialSchema), async (req, res) => {
  const b = req.body;
  res.status(201).json(await db.one('INSERT INTO testimonials (author_name, rating, content, source, source_url, review_date, verified, published) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *', [b.author_name, b.rating ?? null, b.content, b.source, b.source_url, b.review_date, b.verified, b.published && b.verified]));
});
r.put('/testimonials/:id', validate(testimonialSchema), async (req, res) => {
  const b = req.body;
  const row = await db.one('UPDATE testimonials SET author_name=$1, rating=$2, content=$3, source=$4, source_url=$5, review_date=$6, verified=$7, published=$8 WHERE id=$9 RETURNING *', [b.author_name, b.rating ?? null, b.content, b.source, b.source_url, b.review_date, b.verified, b.published && b.verified, Number(req.params.id)]);
  if (!row) throw httpError(404, 'Not found');
  res.json(row);
});
r.delete('/testimonials/:id', async (req, res) => {
  await db.query('DELETE FROM testimonials WHERE id = $1', [Number(req.params.id)]);
  res.json({ ok: true });
});

// ---- Contact enquiries: managed in routes/enquiries.js (/api/enquiries), shared by admin and staff.

// ---- SMS
r.get('/sms-logs', async (_req, res) => res.json(await db.many('SELECT * FROM sms_logs ORDER BY id DESC LIMIT 200')));
r.post('/sms-test', adminOnly, validate(z.object({ mobile: str(20) })), async (req, res) => {
  res.json(await sendSms(req.body.mobile, 'Test message from Stay Smile Dental Care.', 'test'));
});

// ---- Email (SMTP): admin only. The password is write-only: it is never returned to the browser.
const smtpSchema = z.object({
  host: str(200).min(3, 'Enter the SMTP host, e.g. smtp.gmail.com'),
  port: z.coerce.number().int().min(1).max(65535),
  secure: z.boolean().default(false),
  user: str(200).min(3, 'Enter the SMTP username (for Gmail, the full Gmail address)'),
  password: z.preprocess((v) => (v === '' ? undefined : v), z.string().max(200).optional()),
  fromEmail: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().toLowerCase().email('Enter a valid email address').optional()),
  fromName: optStr(100),
  clearPassword: z.boolean().optional(),
});
r.get('/smtp', adminOnly, async (_req, res) => res.json(await getSmtpPublic()));
r.put('/smtp', adminOnly, validate(smtpSchema), async (req, res) => {
  const saved = await saveSmtpConfig({ ...req.body, password: req.body.password?.replace(/\s+/g, '') });
  await audit(null, req.user.id, 'update', 'settings', 'smtp', { host: req.body.host, port: req.body.port, user: req.body.user, passwordChanged: !!req.body.password });
  res.json(saved);
});
r.post('/smtp/verify', adminOnly, async (req, res) => {
  const result = await verifySmtp();
  await audit(null, req.user.id, 'verify', 'settings', 'smtp', { ok: true });
  res.json({ ...result, smtp: await getSmtpPublic() });
});
r.post('/smtp/test', adminOnly, validate(z.object({ to: z.string().trim().toLowerCase().email('Enter a valid email address') })), async (req, res) => {
  const info = await sendEmail({
    to: req.body.to,
    subject: 'Test email from Stay Smile Dental Care',
    text: 'This is a test email from the Stay Smile Dental Care clinic system. Your SMTP settings work.',
  });
  await audit(null, req.user.id, 'test_email', 'settings', 'smtp', { to: req.body.to });
  res.json({ ok: true, messageId: info.messageId });
});

// ---- Google rating (Places API): status and manual refresh
r.get('/google-rating', adminOnly, async (_req, res) => res.json(await ratingStatus()));
r.post('/google-rating/refresh', adminOnly, async (req, res) => {
  try {
    await refreshGoogleRating();
  } catch (err) {
    throw httpError(502, `Google rating was not updated: ${err.message}`, { expose: true, data: await ratingStatus() });
  }
  await audit(null, req.user.id, 'refresh', 'settings', 'google_rating');
  res.json(await ratingStatus());
});

// ---- Audit trail
r.get('/audit', adminOnly, async (req, res) => {
  const { limit, offset } = pageQuery({ limit: 100, ...req.query });
  res.json(await db.many(`SELECT a.*, u.name AS user_name FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT ${limit} OFFSET ${offset}`));
});

// ---- Backup: full JSON export of the clinic's data (password hashes excluded).
const BACKUP_TABLES = ['settings', 'patients', 'appointments', 'patient_treatments', 'invoices', 'invoice_items', 'invoice_expenses', 'invoice_emails', 'medications', 'payments', 'notifications', 'contact_messages', 'contact_replies', 'gallery_images', 'testimonials', 'id_counters', 'audit_logs', 'sms_logs'];
r.get('/backup', adminOnly, async (req, res) => {
  const data = { generated_at: new Date().toISOString(), database: db.kind, tables: {} };
  data.tables.users = await db.many('SELECT id, name, email, role, active, created_at FROM users');
  for (const t of BACKUP_TABLES) {
    // The encrypted SMTP password row stays out of backups.
    data.tables[t] = await db.many(t === 'settings' ? 'SELECT * FROM settings WHERE key <> $1 ORDER BY 1' : `SELECT * FROM ${t} ORDER BY 1`, t === 'settings' ? [SMTP_KEY] : []);
  }
  await audit(null, req.user.id, 'backup', 'system', null);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="staysmile-backup-${today()}.json"`);
  res.send(JSON.stringify(data, null, 1));
});

r.get('/system', adminOnly, async (_req, res) => {
  const counts = {};
  for (const t of ['patients', 'appointments', 'invoices', 'payments', 'notifications']) counts[t] = (await db.one(`SELECT COUNT(*)::int AS n FROM ${t}`)).n;
  res.json({ database: db.kind, smsProvider: config.sms.provider, imageStorage: config.cloudinaryUrl ? 'cloudinary' : 'local', timezone: config.timezone, counts });
});

export default r;
