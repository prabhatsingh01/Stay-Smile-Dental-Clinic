import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { config, ROOT } from './config.js';
import { initDb, db } from './db/index.js';
import { requireAuth, notFound, errorHandler } from './middleware/index.js';
import { seedSettings } from './services/settings.js';
import { seedCatalog } from './services/catalog.js';
import { refreshGoogleRating, googleConfigured } from './services/googleRating.js';
import { expireOldSessions } from './services/sessions.js';
import { startScheduler, processDateNotifications, refreshNotificationsIfStale } from './services/notifications.js';
import authRoutes from './routes/auth.js';
import publicRoutes from './routes/public.js';
import patientRoutes from './routes/patients.js';
import appointmentRoutes from './routes/appointments.js';
import treatmentRoutes from './routes/treatments.js';
import invoiceRoutes from './routes/invoices.js';
import paymentRoutes from './routes/payments.js';
import dashboardRoutes from './routes/dashboard.js';
import notificationRoutes from './routes/notifications.js';
import reportRoutes from './routes/reports.js';
import adminRoutes from './routes/admin.js';
import enquiryRoutes from './routes/enquiries.js';
import catalogRoutes from './routes/catalog.js';

async function ensureAdmin() {
  const { n } = await db.one('SELECT COUNT(*)::int AS n FROM users');
  if (n > 0) return;
  let { email, password, name } = config.admin;
  if (!email || !password) {
    if (config.isProd) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD to create the first admin account.');
    email = email || 'admin@staysmile.local';
    password = crypto.randomBytes(9).toString('base64url');
    // Development only: record the generated password in server/.env so it is not lost.
    const envPath = path.join(ROOT, '.env');
    fs.appendFileSync(envPath, `\n# First admin account created ${new Date().toISOString()}\nADMIN_EMAIL=${email}\nADMIN_PASSWORD=${password}\n`);
    console.log(`[setup] Created the first admin account (${email}). Its password was saved to server/.env`);
  }
  await db.query('INSERT INTO users (name, email, role, password_hash) VALUES ($1,$2,$3,$4)', [name, email.toLowerCase(), 'admin', await bcrypt.hash(password, 12)]);
}

export async function createApp() {
  await initDb();
  await seedSettings();
  await seedCatalog();
  await ensureAdmin();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com'],
          frameSrc: ['https://www.google.com', 'https://maps.google.com'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          scriptSrc: ["'self'"],
          connectSrc: ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use((req, res, next) => {
    // The site needs no camera, microphone, location or payment APIs; API answers are never indexed by search engines.
    res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
    if (req.path.startsWith('/api')) res.set('X-Robots-Tag', 'noindex, nofollow');
    next();
  });
  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  if (process.env.NODE_ENV === 'development') app.use(morgan('dev'));
  app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }));

  app.get('/api/health', async (_req, res) => {
    await db.query('SELECT 1');
    res.json({ ok: true, database: db.kind });
  });
  app.use('/uploads', express.static(config.uploadsDir, { maxAge: '30d' }));
  // Images kept in the database (uploads made on Vercel).
  app.get('/uploads/db/:file', async (req, res) => {
    const id = Number.parseInt(req.params.file, 10);
    const row = Number.isInteger(id) ? await db.one('SELECT mime_type, data FROM media WHERE id = $1', [id]) : null;
    if (!row) return res.status(404).end();
    res.set('Content-Type', row.mime_type).set('Cache-Control', 'public, max-age=31536000, immutable').send(Buffer.from(row.data));
  });
  app.use('/api/auth', authRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/patients', requireAuth, patientRoutes);
  app.use('/api/appointments', requireAuth, appointmentRoutes);
  app.use('/api/treatments', requireAuth, treatmentRoutes);
  app.use('/api/invoices', requireAuth, invoiceRoutes);
  app.use('/api/payments', requireAuth, paymentRoutes);
  app.use('/api/dashboard', requireAuth, dashboardRoutes);
  app.use('/api/notifications', requireAuth, (_req, _res, next) => { refreshNotificationsIfStale(); next(); }, notificationRoutes);
  // Called by Vercel Cron (see server/vercel.json). Vercel sends "Authorization: Bearer <CRON_SECRET>".
  app.get('/api/cron/notifications', async (req, res) => {
    if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });
    await processDateNotifications();
    await expireOldSessions().catch(() => {});
    // Daily refresh of the Google rating (the website also refreshes it on demand when the cache is older than 12 hours).
    const rating = googleConfigured() ? await refreshGoogleRating().then(() => 'updated', (e) => `failed: ${e.message}`) : 'not configured';
    res.json({ ok: true, rating });
  });
  app.use('/api/enquiries', requireAuth, enquiryRoutes);
  app.use('/api/reports', requireAuth, reportRoutes);
  app.use('/api/billing-catalog', requireAuth, catalogRoutes);
  app.use('/api/admin', requireAuth, adminRoutes);
  app.use('/api', notFound);

  // In production the built React site is served by the same server.
  const dist = path.resolve(ROOT, '..', 'client', 'dist');
  if (fs.existsSync(dist)) {
    // Hashed build files are cached for a year; pages are always revalidated.
    app.use('/assets', express.static(path.join(dist, 'assets'), { maxAge: '365d', immutable: true }));
    app.use(express.static(dist, { maxAge: '7d', index: false, extensions: [] }));
    // Pre-rendered public pages (dist/<path>.html, see client/scripts/prerender.mjs); everything else gets the app shell.
    app.get(/^(?!\/api|\/uploads).*/, (req, res) => {
      const clean = req.path.replace(/\/+$/, '') || '/';
      const file = clean === '/' ? path.join(dist, 'index.html') : path.join(dist, `${clean.slice(1)}.html`);
      const safe = file.startsWith(dist + path.sep) && /^[a-z0-9\-/]*$/i.test(clean) && fs.existsSync(file);
      res.set('Cache-Control', 'no-cache');
      res.sendFile(safe ? file : fs.existsSync(path.join(dist, 'app.html')) ? path.join(dist, 'app.html') : path.join(dist, 'index.html'));
    });
  }
  app.use(errorHandler);
  return app;
}

