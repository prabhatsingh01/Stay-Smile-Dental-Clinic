import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');

const isProd = process.env.NODE_ENV === 'production';

if (isProd && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  throw new Error('JWT_SECRET must be set (at least 32 characters) in production.');
}
if (isProd && !process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL must be set in production.');
}

export const config = {
  isProd,
  port: Number(process.env.PORT || 5000),
  databaseUrl: process.env.DATABASE_URL || '',
  // Used only when DATABASE_URL is empty: an embedded PostgreSQL (PGlite) for local development.
  pgliteDir: process.env.PGLITE_DIR || path.join(ROOT, '.data', 'pglite'),
  jwtSecret: process.env.JWT_SECRET || 'dev-only-insecure-secret-change-me-please-0000',
  // Session length without "Remember me" (hours; JWT_EXPIRES like "12h" is still honoured) and with it (days).
  // Both are enforced in the JWT expiry and in the auth_sessions row.
  sessionHours: Math.max(1, Number(process.env.SESSION_HOURS || String(process.env.JWT_EXPIRES || '12h').replace(/h$/i, '') || 12) || 12),
  rememberDays: Math.max(1, Number(process.env.REMEMBER_ME_DAYS || 30) || 30),
  // Google rating (Places API). The key stays on the server and is never sent to the browser.
  google: {
    placesKey: process.env.GOOGLE_PLACES_API_KEY || '',
    placeId: process.env.GOOGLE_PLACE_ID || '',
    cacheHours: Math.max(1, Number(process.env.GOOGLE_RATING_CACHE_HOURS || 12) || 12),
  },
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  // Public address of the website, used in password reset links. Defaults to CLIENT_ORIGIN.
  appUrl: process.env.APP_URL || process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  timezone: process.env.CLINIC_TIMEZONE || 'Asia/Kolkata',
  admin: {
    name: process.env.ADMIN_NAME || 'Clinic Admin',
    email: process.env.ADMIN_EMAIL || '',
    password: process.env.ADMIN_PASSWORD || '',
  },
  cloudinaryUrl: process.env.CLOUDINARY_URL || '',
  uploadsDir: path.join(ROOT, 'uploads'),
  sms: {
    provider: (process.env.SMS_PROVIDER || 'log').toLowerCase(), // log | fast2sms | msg91 | twilio
    fast2smsKey: process.env.FAST2SMS_API_KEY || '',
    msg91AuthKey: process.env.MSG91_AUTH_KEY || '',
    msg91SenderId: process.env.MSG91_SENDER_ID || '',
    msg91TemplateId: process.env.MSG91_TEMPLATE_ID || '',
    twilioSid: process.env.TWILIO_ACCOUNT_SID || '',
    twilioToken: process.env.TWILIO_AUTH_TOKEN || '',
    twilioFrom: process.env.TWILIO_FROM || '',
  },
};
