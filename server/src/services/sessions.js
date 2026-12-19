import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { db } from '../db/index.js';

/**
 * Sign-in sessions for admin and staff.
 *
 * Every successful login creates one auth_sessions row with a random id (sid) and a new JWT that carries
 * { sub: user id, role, sid, iat, exp } and an audience per role ("ssdc-admin" / "ssdc-staff").
 * The JWT lives only in an httpOnly cookie; neither the token nor the password is ever written to the database.
 * Each request checks the JWT signature and expiry and then the session row, so logging out (or revoking)
 * a session makes its token useless immediately, even before it expires.
 */

export const COOKIE = 'ssdc_token';
const ISSUER = 'stay-smile-dental';
export const audienceFor = (role) => (role === 'admin' ? 'ssdc-admin' : 'ssdc-staff');
const ACTIVITY_WRITE_MS = 60 * 1000; // last_activity_at is updated at most once a minute per session

export const sessionMs = (remember) => (remember ? config.rememberDays * 24 * 60 * 60 * 1000 : config.sessionHours * 60 * 60 * 1000);

/** A short, human-readable browser and OS summary from the User-Agent header. */
export function deviceSummary(ua = '') {
  const browser =
    (/Edg\//.test(ua) && 'Edge') || (/OPR\/|Opera/.test(ua) && 'Opera') || (/SamsungBrowser/.test(ua) && 'Samsung Internet') ||
    (/Chrome\//.test(ua) && 'Chrome') || (/Firefox\//.test(ua) && 'Firefox') || (/Safari\//.test(ua) && 'Safari') || 'Browser';
  const os =
    (/Android/.test(ua) && 'Android') || (/iPhone|iPad|iPod/.test(ua) && 'iOS') || (/Windows/.test(ua) && 'Windows') ||
    (/Mac OS X|Macintosh/.test(ua) && 'macOS') || (/Linux/.test(ua) && 'Linux') || 'Unknown OS';
  const kind = /Mobi|Android|iPhone|iPod/.test(ua) ? 'Mobile' : /iPad|Tablet/.test(ua) ? 'Tablet' : 'Desktop';
  return `${browser} on ${os} (${kind})`;
}

/** Creates the session row, signs a fresh JWT and sets the cookie. */
export async function startSession(res, req, user, { remember = false, portal = null } = {}) {
  const sid = crypto.randomBytes(24).toString('base64url');
  const ms = sessionMs(remember);
  const expiresAt = new Date(Date.now() + ms);
  const ua = String(req.headers['user-agent'] || '').slice(0, 400);
  await db.query(
    `INSERT INTO auth_sessions (id, user_id, role, portal, remember, expires_at, ip, user_agent, device) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [sid, user.id, user.role, portal, remember, expiresAt, req.ip || null, ua || null, deviceSummary(ua)],
  );
  const token = jwt.sign({ sub: user.id, role: user.role, sid }, config.jwtSecret, {
    expiresIn: Math.floor(ms / 1000),
    audience: audienceFor(user.role),
    issuer: ISSUER,
  });
  setCookie(res, token, remember ? ms : null);
  return { sid, expiresAt, remember };
}

function setCookie(res, token, maxAge) {
  // Without "Remember me" this is a browser-session cookie (gone when the browser closes); the JWT still expires on its own.
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: config.isProd, path: '/', ...(maxAge ? { maxAge } : {}) });
}

export function clearCookie(res) {
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'strict', secure: config.isProd, path: '/' });
}

/** Reads and verifies the token. Returns the payload or null. Admin and staff tokens are checked against their own audience. */
export function readToken(req) {
  const header = req.headers.authorization || '';
  const token = req.cookies?.[COOKIE] || (header.startsWith('Bearer ') ? header.slice(7) : null);
  if (!token) return { token: null, payload: null };
  try {
    const unverified = jwt.decode(token);
    const role = unverified?.role === 'admin' ? 'admin' : 'staff';
    const payload = jwt.verify(token, config.jwtSecret, { audience: audienceFor(role), issuer: ISSUER, algorithms: ['HS256'] });
    return { token, payload };
  } catch (err) {
    return { token, payload: null, error: err };
  }
}

/** Loads an active session for the payload, or explains why it cannot be used. */
export async function loadSession(payload) {
  if (!payload?.sid) return { error: 'Your session has expired. Please sign in again.' };
  const s = await db.one('SELECT * FROM auth_sessions WHERE id = $1', [payload.sid]);
  if (!s || s.user_id !== payload.sub) return { error: 'Your session has expired. Please sign in again.' };
  if (s.status !== 'active') {
    return { error: s.end_reason === 'password_changed' ? 'Your password was changed. Please sign in again.' : 'You have been signed out. Please sign in again.' };
  }
  if (new Date(s.expires_at).getTime() <= Date.now()) {
    await db.query(`UPDATE auth_sessions SET status = 'expired', end_reason = 'expired', logout_at = expires_at WHERE id = $1 AND status = 'active'`, [s.id]);
    return { error: 'Your session has expired. Please sign in again.' };
  }
  if (Date.now() - new Date(s.last_activity_at).getTime() > ACTIVITY_WRITE_MS) {
    db.query('UPDATE auth_sessions SET last_activity_at = now() WHERE id = $1', [s.id]).catch(() => {});
  }
  return { session: s };
}

/** Ends one session (logout, return to website, revoke). Ending an already-ended session does nothing. */
export async function endSession(sid, reason = 'logout', q = db) {
  if (!sid) return 0;
  const status = reason === 'revoked' ? 'revoked' : 'logged_out';
  const { rowCount } = await q.query(
    `UPDATE auth_sessions SET status = $2, end_reason = $3, logout_at = now() WHERE id = $1 AND status = 'active'`,
    [sid, status, reason],
  );
  return rowCount;
}

/** Ends every active session of a user, optionally keeping one (used after a password change). */
export async function endUserSessions(userId, reason, { exceptSid = null, q = db } = {}) {
  const { rowCount } = await q.query(
    `UPDATE auth_sessions SET status = 'revoked', end_reason = $2, logout_at = now()
     WHERE user_id = $1 AND status = 'active' AND ($3::text IS NULL OR id <> $3)`,
    [userId, reason, exceptSid],
  );
  return rowCount;
}

/** Marks sessions whose time ran out as expired (housekeeping; validity never depends on this having run). */
export async function expireOldSessions() {
  await db.query(`UPDATE auth_sessions SET status = 'expired', end_reason = 'expired', logout_at = expires_at WHERE status = 'active' AND expires_at <= now()`);
}
