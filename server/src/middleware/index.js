import { ZodError } from 'zod';
import { config } from '../config.js';
import { db } from '../db/index.js';

import { COOKIE, readToken, loadSession } from '../services/sessions.js';

export { COOKIE };

export function httpError(status, message, extra = {}) {
  return Object.assign(new Error(message), { status, ...extra });
}

/**
 * Verifies the JWT (signature, expiry, audience for the role), then the server-side session it names,
 * then loads the user. The role always comes from the database, never from the browser.
 */
export async function requireAuth(req, res, next) {
  // Patient and billing data must never be kept by the browser cache or a shared proxy (Back button after logout).
  res.set('Cache-Control', 'no-store, private');
  res.set('Pragma', 'no-cache');
  const { token, payload } = readToken(req);
  if (!token) return next(httpError(401, 'Please sign in to continue.'));
  if (!payload) return next(httpError(401, 'Your session has expired. Please sign in again.'));
  try {
    const { session, error } = await loadSession(payload);
    if (error) return next(httpError(401, error));
    const user = await db.one('SELECT id, name, email, role, active, password_changed_at FROM users WHERE id = $1', [payload.sub]);
    if (!user || !user.active) return next(httpError(401, 'Your account is not active.'));
    // A role change (admin <-> staff) needs a fresh sign-in, so a token can never carry stale permissions.
    if (user.role !== payload.role || user.role !== session.role) return next(httpError(401, 'Your account was changed. Please sign in again.'));
    // A password reset or change signs out every session that was opened before it.
    if (user.password_changed_at && payload.iat * 1000 < new Date(user.password_changed_at).getTime() - 1000) {
      return next(httpError(401, 'Your password was changed. Please sign in again.'));
    }
    delete user.password_changed_at;
    req.user = user;
    req.session = { id: session.id, remember: session.remember, expires_at: session.expires_at, login_at: session.login_at };
    next();
  } catch (err) {
    next(err);
  }
}

export const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.user?.role) ? next() : next(httpError(403, 'You do not have permission to do this.'));

/** Validates req.body (or another part) with a zod schema and replaces it with the parsed value. */
export const validate = (schema, part = 'body') => (req, _res, next) => {
  const parsed = schema.safeParse(req[part]);
  if (!parsed.success) return next(parsed.error);
  if (part === 'query') req.validQuery = parsed.data;
  else req[part] = parsed.data;
  next();
};

export function notFound(req, _res, next) {
  next(httpError(404, `Not found: ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    const fields = {};
    for (const issue of err.issues) {
      const key = issue.path.join('.') || '_';
      if (!fields[key]) fields[key] = issue.message;
    }
    return res.status(400).json({ error: 'Please check the highlighted fields.', fields });
  }
  if (err.code === '23505') {
    // unique_violation from PostgreSQL
    const msg = /uq_appt_slot/.test(err.constraint || err.message || '')
      ? 'This time slot is already booked for the selected dentist. Please choose another time.'
      : 'A record with these details already exists.';
    return res.status(409).json({ error: msg });
  }
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'Image must be smaller than 5 MB.' });
  const status = err.status || 500;
  if (status >= 500 && !err.expose) console.error(err);
  else if (status >= 500) console.warn('[' + status + ']', err.message);
  res.status(status).json({
    // Unexpected errors are hidden in production; deliberate ones (e.g. an SMTP failure) keep their message.
    error: status >= 500 && config.isProd && !err.expose ? 'Something went wrong. Please try again.' : err.message,
    ...(err.fields ? { fields: err.fields } : {}),
    ...(err.data ? { data: err.data } : {}),
  });
}
