import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { requireAuth, requireRole, validate, httpError } from '../middleware/index.js';
import { audit } from '../services/storage.js';
import { sendEmail, escapeHtml } from '../services/email.js';
import { getSetting } from '../services/settings.js';
import { startSession, clearCookie, readToken, endSession, endUserSessions, expireOldSessions } from '../services/sessions.js';
import { email, str, pageQuery } from './schemas.js';

const r = Router();

const LIMIT_MSG = { error: 'Too many sign-in attempts. Please try again in 15 minutes.' };
// Per device (IP) and, separately, per account: failed attempts against one email are capped even from many IPs.
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: LIMIT_MSG });
const accountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: false,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `acct:${String(req.body?.email || '').trim().toLowerCase().slice(0, 200)}`,
  message: LIMIT_MSG,
});

const password = z.string().min(8, 'Use at least 8 characters').max(128);
let dummy = null;
const dummyHash = () => (dummy ||= bcrypt.hash(crypto.randomBytes(16).toString('hex'), 12));
const sha = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
// Where login codes (admin and staff) are emailed. Leave ADMIN_LOGIN_OTP_EMAIL empty to turn the code step off.
const OTP_EMAIL = (process.env.ADMIN_LOGIN_OTP_EMAIL || '').trim();
const OTP_MINUTES = 10;
const maskEmail = (e) => e.replace(/^(.).*?(@.*)$/, '$1***$2');
const portalEnum = z.enum(['admin', 'staff']);
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });

r.post(
  '/login',
  loginLimiter,
  accountLimiter,
  validate(z.object({ email, password: z.string().min(1, 'Enter your password').max(200), portal: portalEnum.optional(), remember: z.boolean().optional().default(false) })),
  async (req, res) => {
    const { email: em, password: pw, portal, remember } = req.body;
    const user = await db.one('SELECT * FROM users WHERE email = $1', [em]);
    // Compare against a real (random) hash when the user is missing, so the response time does not reveal which emails exist.
    const ok = await bcrypt.compare(pw, user?.password_hash || (await dummyHash()));
    if (!user || !ok || !user.active) {
      await audit(null, user?.id || null, 'login_failed', 'user', user?.id || null, { portal, ip: req.ip });
      throw httpError(401, 'Incorrect email or password.');
    }
    // Admin and staff sign in on their own pages, and each gets a token for its own role only.
    if (portal === 'admin' && user.role !== 'admin') throw httpError(403, 'This is a staff account. Please use the User-Staff login.');
    if (portal === 'staff' && user.role !== 'staff') throw httpError(403, 'This is an admin account. Please use the Admin login.');
    // Admin and staff accounts need an emailed one-time code after the password (when ADMIN_LOGIN_OTP_EMAIL is set).
    if (OTP_EMAIL) {
      const challenge = crypto.randomBytes(32).toString('hex');
      const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      await db.query("DELETE FROM login_otps WHERE user_id = $1 OR expires_at < now() - interval '1 day'", [user.id]);
      await db.query(
        `INSERT INTO login_otps (user_id, challenge_hash, code_hash, portal, remember, expires_at, requested_ip)
         VALUES ($1, $2, $3, $4, $5, now() + ($6 || ' minutes')::interval, $7)`,
        [user.id, sha(challenge), sha(code), portal || user.role, !!remember, String(OTP_MINUTES), req.ip],
      );
      try {
        await sendEmail({
          to: OTP_EMAIL,
          subject: `Your Stay Smile ${user.role} login code: ${code}`,
          text: `Your Stay Smile Dental Care ${user.role} login code is ${code}.\nIt expires in ${OTP_MINUTES} minutes. Account: ${user.name} <${user.email}> (${user.role}). If this was not you, change that account's password.`,
          html: `<p>Your Stay Smile Dental Care ${escapeHtml(user.role)} login code is</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px">${escapeHtml(code)}</p><p>It expires in ${OTP_MINUTES} minutes.<br>Account: ${escapeHtml(user.name)} (${escapeHtml(user.email)}), ${escapeHtml(user.role)}</p><p>If this was not you, change that account's password.</p>`,
        });
      } catch (err) {
        await db.query('DELETE FROM login_otps WHERE challenge_hash = $1', [sha(challenge)]);
        await audit(null, user.id, 'login_otp_send_failed', 'user', user.id, { error: String(err.message).slice(0, 200) });
        throw httpError(502, 'Could not send the login code by email. Please try again, or contact the site administrator.');
      }
      await audit(null, user.id, 'login_otp_sent', 'user', user.id, { portal, ip: req.ip });
      return res.json({ otp_required: true, challenge, expires_in: OTP_MINUTES * 60, sent_to: maskEmail(OTP_EMAIL) });
    }
    await finishLogin(req, res, user, { remember, portal });
  },
);

r.post(
  '/login/verify',
  loginLimiter,
  validate(z.object({ challenge: z.string().min(10).max(200), code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') })),
  async (req, res) => {
    const { challenge, code } = req.body;
    const row = await db.one('SELECT * FROM login_otps WHERE challenge_hash = $1', [sha(challenge)]);
    if (!row || row.used_at || new Date(row.expires_at) < new Date()) throw httpError(401, 'This code has expired. Please sign in again.');
    if (row.attempts >= 5) {
      await db.query('DELETE FROM login_otps WHERE id = $1', [row.id]);
      throw httpError(429, 'Too many wrong codes. Please sign in again.');
    }
    const good = crypto.timingSafeEqual(Buffer.from(sha(code)), Buffer.from(row.code_hash));
    if (!good) {
      await db.query('UPDATE login_otps SET attempts = attempts + 1 WHERE id = $1', [row.id]);
      await audit(null, row.user_id, 'login_otp_failed', 'user', row.user_id, { ip: req.ip });
      throw httpError(401, 'Incorrect code.');
    }
    const used = await db.query('UPDATE login_otps SET used_at = now() WHERE id = $1 AND used_at IS NULL', [row.id]);
    if (!used.rowCount) throw httpError(401, 'This code has already been used. Please sign in again.');
    const user = await db.one('SELECT * FROM users WHERE id = $1', [row.user_id]);
    if (!user || !user.active) throw httpError(401, 'Incorrect email or password.');
    await finishLogin(req, res, user, { remember: row.remember, portal: row.portal });
  },
);

async function finishLogin(req, res, user, { remember, portal }) {
  const s = await startSession(res, req, user, { remember, portal: portal || user.role });
  await db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
  await audit(null, user.id, 'login', 'user', user.id, { portal: portal || user.role, remember, session: s.sid.slice(0, 8) });
  res.json({ user: publicUser(user), session: { remember: s.remember, expires_at: s.expiresAt } });
}

/**
 * Ends this browser's session: the server-side session is invalidated (the token can never be used again)
 * and the cookie is cleared. reason "website" is used when the user leaves the dashboard for the public website.
 * Only this session ends; the same user's other devices and other users are not affected.
 */
r.post('/logout', validate(z.object({ reason: z.enum(['logout', 'website']).optional().default('logout') }).default({})), async (req, res) => {
  const { payload } = readToken(req);
  if (payload?.sid) {
    const ended = await endSession(payload.sid, req.body.reason);
    if (ended) await audit(null, payload.sub, req.body.reason === 'website' ? 'logout_to_website' : 'logout', 'user', payload.sub);
  }
  clearCookie(res);
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true });
});

r.get('/me', requireAuth, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ user: req.user, session: { remember: req.session.remember, expires_at: req.session.expires_at, login_at: req.session.login_at } });
});

/**
 * Like /me, but answers 200 with { user: null } when nobody is signed in, so the dashboard can check the session
 * without the browser logging a failed request. Uses the same full verification as every protected route.
 */
r.get('/session', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const { token } = readToken(req);
  if (!token) return res.json({ user: null });
  requireAuth(req, res, (err) => {
    if (err) {
      if (err.status === 401) {
        clearCookie(res);
        return res.json({ user: null, reason: err.message });
      }
      return next(err);
    }
    res.json({ user: req.user, session: { remember: req.session.remember, expires_at: req.session.expires_at, login_at: req.session.login_at } });
  });
});

r.post('/change-password', requireAuth, validate(z.object({ currentPassword: z.string().min(1), newPassword: password })), async (req, res) => {
  const u = await db.one('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!(await bcrypt.compare(req.body.currentPassword, u.password_hash))) throw httpError(400, 'Your current password is incorrect.', { fields: { currentPassword: 'Incorrect password' } });
  await db.query('UPDATE users SET password_hash = $1, password_changed_at = now() WHERE id = $2', [await bcrypt.hash(req.body.newPassword, 12), req.user.id]);
  // Every session (other devices included) ends; this browser continues on a fresh session.
  await endUserSessions(req.user.id, 'password_changed');
  await audit(null, req.user.id, 'change_password', 'user', req.user.id);
  await startSession(res, req, req.user, { remember: req.session.remember, portal: req.user.role });
  res.json({ ok: true });
});

// ---- Forgot password (admin and staff accounts), by email link
// The token is 32 random bytes; only its SHA-256 hash is stored. It expires after RESET_MINUTES and works once.
const RESET_MINUTES = 20;
const forgotLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many password reset requests. Please try again in 15 minutes.' } });
const tokenLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Please try again in 15 minutes.' } });
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const GENERIC = 'If that email belongs to an account, a password reset link has been sent to it. The link expires in 20 minutes.';

async function sendResetEmail(user, ip) {
  try {
    const token = crypto.randomBytes(32).toString('base64url');
    await db.tx(async (q) => {
      // Only the newest link works.
      await q.query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [user.id]);
      await q.query(
        `INSERT INTO password_resets (user_id, token_hash, expires_at, requested_ip, portal) VALUES ($1, $2, now() + ($3 || ' minutes')::interval, $4, $5)`,
        [user.id, sha256(token), String(RESET_MINUTES), ip || null, user.role],
      );
    });
    const clinic = await getSetting('clinic');
    const kind = user.role === 'admin' ? 'admin' : 'staff';
    // The link is built from the configured site address, never from the request's Host header.
    const link = `${config.appUrl.replace(/\/$/, '')}/${kind}/reset-password?token=${token}`;
    await sendEmail({
      to: user.email,
      subject: `Reset your ${clinic.name} ${kind} password`,
      text: `Hello ${user.name},\n\nSomeone (hopefully you) asked to reset the password for your ${kind} account.\nOpen this link within ${RESET_MINUTES} minutes to choose a new password:\n\n${link}\n\nThe link works once. If you did not ask for this, ignore this email: your password stays the same.\n\n${clinic.name}`,
      html: `<div style="font-family:Segoe UI,Arial,sans-serif;color:#1d2b3a;font-size:14px;line-height:1.5"><p>Hello ${escapeHtml(user.name)},</p><p>Someone (hopefully you) asked to reset the password for your ${kind} account. Open this link within ${RESET_MINUTES} minutes to choose a new password:</p><p><a href="${escapeHtml(link)}" style="display:inline-block;background:#1677c9;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">Reset password</a></p><p style="color:#66788a">The link works once. If you did not ask for this, ignore this email: your password stays the same.</p><p style="color:#66788a">${escapeHtml(clinic.name)}</p></div>`,
    });
    await audit(null, user.id, 'password_reset_requested', 'user', user.id, { ip, emailed: true });
  } catch (err) {
    console.warn('[auth] password reset email failed:', err.message);
    await audit(null, user.id, 'password_reset_email_failed', 'user', user.id, { ip, error: err.message.slice(0, 200) }).catch(() => {});
  }
}

r.post('/forgot-password', forgotLimiter, validate(z.object({ email, portal: portalEnum.optional() })), async (req, res) => {
  const user = await db.one('SELECT id, name, email, role, active FROM users WHERE email = $1', [req.body.email]);
  // Same response, and no waiting on the mail server, whether or not the account exists.
  if (user && user.active) sendResetEmail(user, req.ip);
  else await audit(null, null, 'password_reset_unknown_email', 'user', null, { ip: req.ip, portal: req.body.portal });
  res.json({ ok: true, message: GENERIC });
});

async function findValidReset(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
  return db.one(
    `SELECT r.*, u.email, u.role, u.active FROM password_resets r JOIN users u ON u.id = r.user_id
     WHERE r.token_hash = $1 AND r.used_at IS NULL AND r.expires_at > now() AND u.active`,
    [sha256(token)],
  );
}

const INVALID_LINK = 'This reset link is invalid or has expired. Please request a new one.';

r.post('/reset-password/check', tokenLimiter, validate(z.object({ token: z.string().max(200) })), async (req, res) => {
  const row = await findValidReset(req.body.token);
  if (!row) throw httpError(400, INVALID_LINK);
  res.json({ ok: true, expires_at: row.expires_at, role: row.role });
});

r.post('/reset-password', tokenLimiter, validate(z.object({ token: z.string().max(200), password })), async (req, res) => {
  const hash = await bcrypt.hash(req.body.password, 12);
  const role = await db.tx(async (q) => {
    // Claim the token atomically so it can only ever be used once, even by two requests at the same moment.
    const { rows } = await q.query(
      `UPDATE password_resets r SET used_at = now() FROM users u
       WHERE r.token_hash = $1 AND r.used_at IS NULL AND r.expires_at > now() AND u.id = r.user_id AND u.active
       RETURNING r.user_id, u.role`,
      [sha256(req.body.token)],
    );
    if (!rows.length) throw httpError(400, INVALID_LINK);
    const id = rows[0].user_id;
    await q.query('UPDATE users SET password_hash = $1, password_changed_at = now() WHERE id = $2', [hash, id]);
    await q.query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [id]);
    await endUserSessions(id, 'password_changed', { q });
    await audit(q, id, 'password_reset_completed', 'user', id, { ip: req.ip });
    return rows[0].role;
  });
  clearCookie(res);
  res.json({ ok: true, role, message: 'Your password has been changed. Please sign in with the new password.' });
});

// ---- Sessions
const SESSION_COLS = `s.id, s.user_id, s.role, s.portal, s.status, s.remember, s.login_at, s.last_activity_at, s.expires_at, s.logout_at, s.end_reason, s.ip, s.device`;
// The session id is shown shortened: it is enough to tell sessions apart without being usable.
const shortId = (row) => ({ ...row, id: undefined, ref: row.id.slice(0, 8), key: row.id });

/** The signed-in user's own sessions. */
r.get('/sessions/mine', requireAuth, async (req, res) => {
  await expireOldSessions();
  const rows = await db.many(`SELECT ${SESSION_COLS} FROM auth_sessions s WHERE s.user_id = $1 ORDER BY s.login_at DESC LIMIT 50`, [req.user.id]);
  res.json(rows.map((x) => ({ ...shortId(x), current: x.id === req.session.id })));
});

/** All admin and staff sessions (admin only), filterable by role, status and user. */
r.get('/sessions', requireAuth, requireRole('admin'), async (req, res) => {
  await expireOldSessions();
  const { limit, offset, page } = pageQuery(req.query);
  const params = [];
  const where = [];
  const add = (sql, v) => {
    params.push(v);
    where.push(sql.replaceAll('?', `$${params.length}`));
  };
  if (['admin', 'staff'].includes(req.query.role)) add('s.role = ?', req.query.role);
  if (['active', 'logged_out', 'expired', 'revoked'].includes(req.query.status)) add('s.status = ?', req.query.status);
  if (req.query.user_id) add('s.user_id = ?', Number(req.query.user_id));
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { n } = await db.one(`SELECT COUNT(*)::int AS n FROM auth_sessions s ${w}`, params);
  const rows = await db.many(
    `SELECT ${SESSION_COLS}, u.name AS user_name, u.email AS user_email FROM auth_sessions s JOIN users u ON u.id = s.user_id ${w} ORDER BY s.login_at DESC LIMIT ${limit} OFFSET ${offset}`,
    params,
  );
  res.json({ rows: rows.map((x) => ({ ...shortId(x), current: x.id === req.session.id })), total: n, page, limit });
});

/** Revoke one session: admins can revoke any session, everyone can revoke their own. */
r.post('/sessions/:key/revoke', requireAuth, async (req, res) => {
  const s = await db.one('SELECT id, user_id, status FROM auth_sessions WHERE id = $1', [String(req.params.key)]);
  if (!s || (req.user.role !== 'admin' && s.user_id !== req.user.id)) throw httpError(404, 'Session not found');
  if (s.status !== 'active') throw httpError(400, 'This session has already ended.');
  await endSession(s.id, 'revoked');
  await audit(null, req.user.id, 'revoke_session', 'user', s.user_id, { session: s.id.slice(0, 8) });
  if (s.id === req.session.id) clearCookie(res);
  res.json({ ok: true, current: s.id === req.session.id });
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
  // A new password, a role change or deactivation signs that user out everywhere.
  if (req.body.password || (req.body.role && req.body.role !== current.role) || req.body.active === false) {
    await endUserSessions(id, req.body.password ? 'password_changed' : 'revoked');
  }
  await audit(null, req.user.id, 'update', 'user', id, { ...req.body, password: req.body.password ? '(changed)' : undefined });
  res.json(user);
});

export default r;
