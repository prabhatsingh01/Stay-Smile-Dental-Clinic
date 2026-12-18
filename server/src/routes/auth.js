import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { COOKIE, requireAuth, requireRole, validate, httpError } from '../middleware/index.js';
import { audit } from '../services/storage.js';
import { sendEmail, escapeHtml } from '../services/email.js';
import { getSetting } from '../services/settings.js';
import { email, str } from './schemas.js';

const r = Router();

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many sign-in attempts. Please try again in 15 minutes.' } });

const password = z.string().min(8, 'Use at least 8 characters').max(128);

function issueSession(res, user) {
  const token = jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpires });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: config.isProd, maxAge: 12 * 60 * 60 * 1000, path: '/' });
}

r.post('/login', loginLimiter, validate(z.object({ email, password: z.string().min(1, 'Enter your password'), portal: z.enum(['admin', 'staff']).optional() })), async (req, res) => {
  const { email: em, password: pw, portal } = req.body;
  const user = await db.one('SELECT * FROM users WHERE email = $1', [em]);
  // Compare against a dummy hash when the user is missing, so timing does not reveal which emails exist.
  const ok = await bcrypt.compare(pw, user?.password_hash || '$2a$12$0000000000000000000000000000000000000000000000000000.');
  if (!user || !ok || !user.active) throw httpError(401, 'Incorrect email or password.');
  if (portal === 'admin' && user.role !== 'admin') throw httpError(403, 'This account is a staff account. Please use the User-Staff login.');
  issueSession(res, user);
  await db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
  await audit(null, user.id, 'login', 'user', user.id);
  res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

r.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

r.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

r.post('/change-password', requireAuth, validate(z.object({ currentPassword: z.string().min(1), newPassword: password })), async (req, res) => {
  const u = await db.one('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!(await bcrypt.compare(req.body.currentPassword, u.password_hash))) throw httpError(400, 'Your current password is incorrect.', { fields: { currentPassword: 'Incorrect password' } });
  await db.query('UPDATE users SET password_hash = $1, password_changed_at = now() WHERE id = $2', [await bcrypt.hash(req.body.newPassword, 12), req.user.id]);
  await audit(null, req.user.id, 'change_password', 'user', req.user.id);
  issueSession(res, req.user); // other sessions are signed out; this one continues
  res.json({ ok: true });
});

// ---- Forgot password (admin accounts), by email link
// The token is 32 random bytes; only its SHA-256 hash is stored. It expires after RESET_MINUTES and works once.
const RESET_MINUTES = 20;
const forgotLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many password reset requests. Please try again in 15 minutes.' } });
const tokenLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Please try again in 15 minutes.' } });
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const GENERIC = 'If that email belongs to an admin account, a password reset link has been sent to it. The link expires in 20 minutes.';

async function sendResetEmail(user, ip) {
  try {
    const token = crypto.randomBytes(32).toString('base64url');
    await db.tx(async (q) => {
      // Only the newest link works.
      await q.query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [user.id]);
      await q.query(`INSERT INTO password_resets (user_id, token_hash, expires_at, requested_ip) VALUES ($1, $2, now() + ($3 || ' minutes')::interval, $4)`, [user.id, sha256(token), String(RESET_MINUTES), ip || null]);
    });
    const clinic = await getSetting('clinic');
    // The link is built from the configured site address, never from the request's Host header.
    const link = `${config.appUrl.replace(/\/$/, '')}/admin/reset-password?token=${token}`;
    await sendEmail({
      to: user.email,
      subject: `Reset your ${clinic.name} admin password`,
      text: `Hello ${user.name},\n\nSomeone (hopefully you) asked to reset the password for your admin account.\nOpen this link within ${RESET_MINUTES} minutes to choose a new password:\n\n${link}\n\nThe link works once. If you did not ask for this, ignore this email: your password stays the same.\n\n${clinic.name}`,
      html: `<div style="font-family:Segoe UI,Arial,sans-serif;color:#1d2b3a;font-size:14px;line-height:1.5"><p>Hello ${escapeHtml(user.name)},</p><p>Someone (hopefully you) asked to reset the password for your admin account. Open this link within ${RESET_MINUTES} minutes to choose a new password:</p><p><a href="${escapeHtml(link)}" style="display:inline-block;background:#1677c9;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">Reset password</a></p><p style="color:#66788a">The link works once. If you did not ask for this, ignore this email: your password stays the same.</p><p style="color:#66788a">${escapeHtml(clinic.name)}</p></div>`,
    });
    await audit(null, user.id, 'password_reset_requested', 'user', user.id, { ip, emailed: true });
  } catch (err) {
    console.warn('[auth] password reset email failed:', err.message);
    await audit(null, user.id, 'password_reset_email_failed', 'user', user.id, { ip, error: err.message.slice(0, 200) }).catch(() => {});
  }
}

r.post('/forgot-password', forgotLimiter, validate(z.object({ email })), async (req, res) => {
  const user = await db.one('SELECT id, name, email, role, active FROM users WHERE email = $1', [req.body.email]);
  // Same response, and no waiting on the mail server, whether or not the account exists.
  if (user && user.active && user.role === 'admin') sendResetEmail(user, req.ip);
  else await audit(null, null, 'password_reset_unknown_email', 'user', null, { ip: req.ip });
  res.json({ ok: true, message: GENERIC });
});

async function findValidReset(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
  return db.one(
    `SELECT r.*, u.email, u.role, u.active FROM password_resets r JOIN users u ON u.id = r.user_id
     WHERE r.token_hash = $1 AND r.used_at IS NULL AND r.expires_at > now() AND u.active AND u.role = 'admin'`,
    [sha256(token)],
  );
}

const INVALID_LINK = 'This reset link is invalid or has expired. Please request a new one.';

r.post('/reset-password/check', tokenLimiter, validate(z.object({ token: z.string().max(200) })), async (req, res) => {
  const row = await findValidReset(req.body.token);
  if (!row) throw httpError(400, INVALID_LINK);
  res.json({ ok: true, expires_at: row.expires_at });
});

r.post('/reset-password', tokenLimiter, validate(z.object({ token: z.string().max(200), password })), async (req, res) => {
  const hash = await bcrypt.hash(req.body.password, 12);
  await db.tx(async (q) => {
    // Claim the token atomically so it can only ever be used once, even by two requests at the same moment.
    const { rows } = await q.query(
      `UPDATE password_resets r SET used_at = now() FROM users u
       WHERE r.token_hash = $1 AND r.used_at IS NULL AND r.expires_at > now() AND u.id = r.user_id AND u.active AND u.role = 'admin'
       RETURNING r.user_id`,
      [sha256(req.body.token)],
    );
    if (!rows.length) throw httpError(400, INVALID_LINK);
    const id = rows[0].user_id;
    await q.query('UPDATE users SET password_hash = $1, password_changed_at = now() WHERE id = $2', [hash, id]);
    await q.query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [id]);
    await audit(q, id, 'password_reset_completed', 'user', id, { ip: req.ip });
  });
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true, message: 'Your password has been changed. Please sign in with the new password.' });
});

// ---- User management (admin only)
r.get('/users', requireAuth, requireRole('admin'), async (_req, res) => {
  res.json(await db.many('SELECT id, name, email, role, active, last_login_at, created_at FROM users ORDER BY id'));
});

r.post('/users', requireAuth, requireRole('admin'), validate(z.object({ name: str(100).min(2), email, role: z.enum(['admin', 'staff']), password })), async (req, res) => {
  const { name, email: em, role, password: pw } = req.body;
  const user = await db.one(
    'INSERT INTO users (name, email, role, password_hash) VALUES ($1,$2,$3,$4) RETURNING id, name, email, role, active, created_at',
    [name, em, role, await bcrypt.hash(pw, 12)],
  );
  await audit(null, req.user.id, 'create', 'user', user.id, { email: em, role });
  res.status(201).json(user);
});

r.patch('/users/:id', requireAuth, requireRole('admin'), validate(z.object({ name: str(100).min(2).optional(), email: email.optional(), role: z.enum(['admin', 'staff']).optional(), active: z.boolean().optional(), password: password.optional() })), async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id && (req.body.active === false || req.body.role === 'staff')) throw httpError(400, 'You cannot deactivate or demote your own account.');
  const current = await db.one('SELECT * FROM users WHERE id = $1', [id]);
  if (!current) throw httpError(404, 'User not found');
  const hash = req.body.password ? await bcrypt.hash(req.body.password, 12) : current.password_hash;
  const user = await db.one(
    'UPDATE users SET name = $1, role = $2, active = $3, password_hash = $4, password_changed_at = CASE WHEN $6 THEN now() ELSE password_changed_at END, email = $7 WHERE id = $5 RETURNING id, name, email, role, active, created_at',
    [req.body.name ?? current.name, req.body.role ?? current.role, req.body.active ?? current.active, hash, id, !!req.body.password, req.body.email ?? current.email],
  );
  await audit(null, req.user.id, 'update', 'user', id, { ...req.body, password: req.body.password ? '(changed)' : undefined });
  res.json(user);
});

export default r;
