import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { db } from '../db/index.js';

/**
 * SMTP email (Gmail with an App Password, or any SMTP server).
 *
 * Where the settings come from:
 *  1. Admin → Backup & Settings → Email (SMTP), stored in the settings table under SMTP_KEY.
 *     The password is encrypted with AES-256-GCM using a key derived from SETTINGS_ENCRYPTION_KEY
 *     (or JWT_SECRET when that is not set) and is never sent back to the browser.
 *  2. Otherwise the SMTP_* environment variables in server/.env.
 */
export const SMTP_KEY = 'smtp_secure';

const encKey = () => crypto.createHash('sha256').update(`smtp:${process.env.SETTINGS_ENCRYPTION_KEY || config.jwtSecret}`).digest();

export function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', encKey(), iv);
  const data = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return `v1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${data.toString('base64')}`;
}

export function decryptSecret(stored) {
  if (!stored) return '';
  try {
    const [v, iv, tag, data] = String(stored).split(':');
    if (v !== 'v1') return '';
    const d = crypto.createDecipheriv('aes-256-gcm', encKey(), Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
  } catch {
    // The encryption key changed (e.g. JWT_SECRET rotated): the admin must enter the password again.
    return '';
  }
}

function envConfig() {
  const e = process.env;
  if (!e.SMTP_HOST) return null;
  const port = Number(e.SMTP_PORT || 587);
  return {
    source: 'environment',
    host: e.SMTP_HOST,
    port,
    secure: e.SMTP_SECURE ? e.SMTP_SECURE === 'true' : port === 465,
    user: e.SMTP_USER || '',
    pass: e.SMTP_PASS || '',
    fromEmail: e.SMTP_FROM_EMAIL || e.SMTP_USER || '',
    fromName: e.SMTP_FROM_NAME || 'Stay Smile Dental Care',
  };
}

async function storedConfig() {
  const row = await db.one('SELECT value FROM settings WHERE key = $1', [SMTP_KEY]);
  return row?.value || null;
}

/** The SMTP settings in use, with the password decrypted. Server-side only. */
export async function getSmtpConfig() {
  const s = await storedConfig();
  if (s?.host) {
    return {
      source: 'admin settings',
      host: s.host,
      port: Number(s.port) || 587,
      secure: !!s.secure,
      user: s.user || '',
      pass: decryptSecret(s.passEnc),
      fromEmail: s.fromEmail || s.user || '',
      fromName: s.fromName || 'Stay Smile Dental Care',
    };
  }
  return envConfig();
}

/** What the Admin Settings page may see: never the password. */
export async function getSmtpPublic() {
  const s = await storedConfig();
  const env = envConfig();
  const active = await getSmtpConfig();
  return {
    host: s?.host || '',
    port: s?.port || 587,
    secure: !!s?.secure,
    user: s?.user || '',
    fromEmail: s?.fromEmail || '',
    fromName: s?.fromName || 'Stay Smile Dental Care',
    passwordSet: !!(s?.passEnc && decryptSecret(s.passEnc)),
    envConfigured: !!env,
    activeSource: active ? active.source : null,
    configured: !!(active && active.host && active.user && active.pass),
    lastVerified: s?.lastVerified || null,
  };
}

export async function saveSmtpConfig({ host, port, secure, user, password, fromEmail, fromName, clearPassword }) {
  const current = (await storedConfig()) || {};
  const next = {
    host: (host || '').trim(),
    port: Number(port) || 587,
    secure: !!secure,
    user: (user || '').trim(),
    fromEmail: (fromEmail || '').trim(),
    fromName: (fromName || '').trim() || 'Stay Smile Dental Care',
    // Keep the saved password unless a new one is typed (the form never receives the old one).
    passEnc: clearPassword ? '' : password ? encryptSecret(password) : current.passEnc || '',
    lastVerified: null,
  };
  await db.query(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [SMTP_KEY, JSON.stringify(next)],
  );
  return getSmtpPublic();
}

async function markVerified() {
  await db.query(`UPDATE settings SET value = jsonb_set(value, '{lastVerified}', to_jsonb(now()::text)) WHERE key = $1`, [SMTP_KEY]);
}

function transport(c) {
  return nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.secure,
    auth: c.user ? { user: c.user, pass: c.pass } : undefined,
    connectionTimeout: 15000,
    greetingTimeout: 10000,
    socketTimeout: 30000,
    // Allow self-signed certificates only for a local test server.
    tls: /^(localhost|127\.0\.0\.1)$/.test(c.host) ? { rejectUnauthorized: false } : undefined,
  });
}

export class EmailNotConfigured extends Error {
  constructor() {
    super('Email is not set up yet. An admin can add the SMTP details under Backup & Settings → Email (SMTP).');
    this.status = 400;
  }
}

function friendly(err) {
  const m = String(err?.message || err);
  if (/Invalid login|535|Username and Password not accepted|BadCredentials/i.test(m)) return 'The SMTP server rejected the username or password. For Gmail, use a 16-character App Password, not your normal password.';
  if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|Greeting never received|Connection timeout/i.test(m)) return `Could not connect to the SMTP server (${m}). Check the host, port and internet connection.`;
  if (/wrong version number|SSL routines/i.test(m)) return 'SSL/TLS mismatch: use port 465 with "Use SSL" on, or port 587 with it off.';
  return m;
}

/** Checks the connection and login without sending anything. */
export async function verifySmtp() {
  const c = await getSmtpConfig();
  if (!c?.host || !c.user || !c.pass) throw new EmailNotConfigured();
  try {
    await transport(c).verify();
  } catch (err) {
    throw Object.assign(new Error(friendly(err)), { status: 502, expose: true });
  }
  if (c.source === 'admin settings') await markVerified();
  return { ok: true, host: c.host, port: c.port, user: c.user, source: c.source };
}

/** Sends one email. Throws (with a readable message) when delivery to the SMTP server fails. */
export async function sendEmail({ to, subject, text, html, attachments, replyTo }) {
  const c = await getSmtpConfig();
  if (!c?.host || !c.user || !c.pass) throw new EmailNotConfigured();
  try {
    const info = await transport(c).sendMail({
      from: { name: c.fromName, address: c.fromEmail || c.user },
      to,
      subject,
      text,
      html,
      attachments,
      ...(replyTo ? { replyTo } : {}),
    });
    if (info.rejected?.length) throw new Error(`The SMTP server rejected the recipient ${info.rejected.join(', ')}`);
    return { messageId: info.messageId, accepted: info.accepted };
  } catch (err) {
    throw Object.assign(new Error(friendly(err)), { status: 502, expose: true });
  }
}

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
