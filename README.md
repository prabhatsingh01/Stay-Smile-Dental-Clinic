# Stay Smile Dental Care: website and clinic management system

A public website for **Stay Smile Dental Care** (Dr. Bandana Kumari, Mayur Vihar Phase III, Delhi) plus a secure admin and staff system for patients, appointments, follow-ups, treatments, billing, payments, reports and notifications.

| Part | Stack |
| --- | --- |
| Website and admin (`client/`) | React 19, Vite, React Router, Tailwind CSS, Recharts, Lucide icons |
| API (`server/`) | Node.js, Express 5, Zod validation, JWT auth in an httpOnly cookie, bcrypt password hashing |
| Database | PostgreSQL (an embedded PostgreSQL-compatible database is used automatically in development when `DATABASE_URL` is empty) |
| Files | PDF invoices, receipts and records (PDFKit), Excel exports (ExcelJS), images stored in `server/uploads/` (database on Vercel; Cloudinary optional) |
| SMS | Booking acknowledgements through Fast2SMS, MSG91 or Twilio (or a log-only mode) |

## Quick start (development)

Requirements: Node.js 20 or newer.

```bash
npm run install:all      # installs server and client packages
cp server/.env.example server/.env   # Windows: copy server\.env.example server\.env
npm run dev              # API on http://localhost:5000, website on http://localhost:5173
```

- Website: http://localhost:5173
- Admin login: http://localhost:5173/admin/login
- Staff login: http://localhost:5173/staff/login

**First admin account.** When the users table is empty, the server creates an admin from `ADMIN_EMAIL` and `ADMIN_PASSWORD`. If those are empty in development, it generates an account and writes the email and password into `server/.env` (look for “First admin account created”). Sign in and change the password from the user menu. More admin and staff users can be added under **Backup & Settings → Users**.

Without `DATABASE_URL`, data is stored in `server/.data/` using the embedded database. This is for development only.

## Using PostgreSQL

1. Create a database, for example in `psql`:
   ```sql
   CREATE DATABASE staysmile;
   ```
2. Set the connection string in `server/.env`:
   ```
   DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/staysmile
   ```
   For hosted databases (Neon, Supabase, Render, RDS) add `?sslmode=require`.
3. Start the server. Tables, indexes and default settings are created automatically (the schema in `server/src/db/schema.sql` is safe to run repeatedly).

## Environment variables (`server/.env`)

| Variable | Required | Purpose |
| --- | --- | --- |
| `NODE_ENV` | yes in production | `production` enables strict checks and serves the built website |
| `PORT` | no | API port, default `5000` |
| `CLIENT_ORIGIN` | production | The website’s origin, e.g. `https://www.example.com` (CORS) |
| `CLINIC_TIMEZONE` | no | Default `Asia/Kolkata`; all dates and reminders use it |
| `APP_URL` | production | Address of the admin panel, used in password-reset email links |
| `DATABASE_URL` | production | PostgreSQL connection string |
| `JWT_SECRET` | production | Random string of 32+ characters. Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `JWT_EXPIRES` | no | Session length, default `12h` |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | first run | Creates the first admin when there are no users |
| `SETTINGS_ENCRYPTION_KEY` | no | Key that encrypts the SMTP password saved in Settings. Defaults to `JWT_SECRET` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME` | for email | SMTP server for invoice emails and admin password reset. Settings → Email (SMTP) overrides these |
| `CLOUDINARY_URL` | no | Optional. Leave empty: website images live in `server/uploads/site/`, admin uploads are saved to `server/uploads/` (or to the database on Vercel) |
| `SMS_PROVIDER` | no | `log` (default, nothing is sent), `fast2sms`, `msg91` or `twilio` |
| `FAST2SMS_API_KEY` | if fast2sms | Fast2SMS API key |
| `MSG91_AUTH_KEY`, `MSG91_SENDER_ID`, `MSG91_TEMPLATE_ID` | if msg91 | MSG91 Flow API credentials |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | if twilio | Twilio credentials and sender number |

The server refuses to start in production if `JWT_SECRET` is missing or short, or if `DATABASE_URL` is missing. Never commit `.env` (it is in `.gitignore`).

### Email (SMTP) with Gmail

1. In the clinic's Google account, turn on 2-Step Verification.
2. Open https://myaccount.google.com/apppasswords and create an App Password (name it, for example, "Clinic CRM").
3. In the admin panel open **Backup & Settings → Email (SMTP)**, press **Fill in Gmail server settings**, enter the Gmail address and paste the 16-character App Password, then **Save**, **Verify connection** and **Send test email**.

The password is stored encrypted on the server and is never sent back to the browser. Invoice emails and password-reset links use these settings. Every invoice email, sent or failed, is listed on the invoice.

### SMS in India (DLT)

Commercial SMS to Indian numbers must use a sender ID and message templates registered on a DLT platform (Jio, Vodafone Idea, Airtel, BSNL and others). Register the five templates from **Backup & Settings → SMS** (booking received, confirmed, rescheduled, cancelled, reminder) exactly as approved, then enter the provider keys. Use **Send test SMS** on that page to check. Every message, sent or failed, appears in the SMS log. SMS failures never block a booking.

## Production deployment

For Vercel + GitHub, follow [DEPLOY-VERCEL.md](DEPLOY-VERCEL.md). For a normal Node server:

```bash
npm run install:all
npm run build                    # builds the website into client/dist
NODE_ENV=production npm start    # serves the API and the website on PORT
```

- Run behind HTTPS (Nginx, Caddy, or a platform such as Render or Railway). The session cookie is `secure` in production.
- Keep the process alive with a process manager (`pm2 start server/src/server.js --name staysmile`) or your platform’s service manager.
- Back up PostgreSQL daily, for example `pg_dump "$DATABASE_URL" -Fc -f staysmile-$(date +%F).dump`. Admins can also download a JSON backup from **Backup & Settings → Backup & audit**.
- Uploaded images are saved in `server/uploads/`; keep that folder on persistent storage (on Vercel they go to the database automatically).

## What the clinic should fill in before going live

All of these are editable in **Backup & Settings** and were deliberately left blank rather than guessed:

- **WhatsApp number**: the floating WhatsApp button only appears once a verified WhatsApp number is entered. The listed phone number is not assumed to be on WhatsApp.
- **Doctor profile**: qualifications, specialisation, experience, registration number and photo.
- **Google rating**: shown as 4.7 from 95 reviews with a “reference information” note until it is checked and marked verified, with a link to the Google listing.
- **Testimonials**: only reviews marked verified and published appear on the website.
- **Clinic photos**: the gallery shows labelled representative stock photos until real photos are uploaded.
- **Email address and social media links**: hidden until filled in.
- **Working hours, holidays and appointment slot length**.

## Features

**Website**: home, about, 12 treatment pages, doctor profile, gallery with category filters, testimonials, contact (click to call, map, enquiry form, hours), online booking with live slot availability, 404 page, SEO metadata and structured data, mobile call button, optional WhatsApp button, scroll to top.

**Booking rules**: bookings are only accepted inside clinic sessions (Tuesday to Sunday 10:00 AM–1:30 PM and 5:00 PM–9:00 PM by default; Monday shows “Please call to confirm availability.”), never in the past, never on closed dates, and never double-booked for the same dentist (enforced by a database unique index). Bookings are created directly as **Scheduled**; there is no confirmation step. Staff later mark each one Visited, Not Visited, Cancelled or Rescheduled. The patient gets an SMS acknowledgement.

**Admin and staff**:
- Operational dashboard: patients, today's and upcoming appointments, visits, follow-ups, appointments awaiting an outcome, recently registered patients, today's activity, today's collection and outstanding balance. Revenue analytics live only in **Payments & Analytics** (admin).
- Patients with permanent IDs `SSDC-YYYY-0001` (generated by the database, never reused; older `SDC-` IDs keep working), compulsory age, strict Indian mobile validation (format only, not OTP-verified), duplicate-mobile checks with a shared family number option, full profile and history, PDF record, Excel export.
- Appointments: list views, awaiting outcome, online bookings, day / week / month calendar, reschedule, cancel, follow-up tracking (Upcoming, Due Today, Overdue, Completed).
- Treatments recorded by Patient ID (name and mobile load automatically), with tooth, doctor, cost, status, clinical notes, medicines and a next-visit date that books a follow-up automatically. Each treatment shows whether and on which invoice it was billed.
- Billing by Patient ID: pick unbilled treatments (a treatment can only be billed once), add manual rows, other / lab expenses (kept apart from clinic revenue), priced medicines, discounts and additional charges. Totals are recalculated on the server. Partial and advance payments, A4 PDF invoices and receipts, printing, and **Send Invoice via Email** with the PDF attached and an email history.
- Payments analytics (admin only) calculated only from successful payments, billed-by-category totals, transaction history, refunds and reversals (admin only, with audit trail), Excel exports by method, date range or selection.
- Outstanding payments with a printable statement.
- Reports and export centre (12 reports, preview and Excel).
- Notifications with badge, history and read / unread, generated automatically from dates every 10 minutes and just after midnight.
- Backup & Settings: clinic details (two phone numbers), email (SMTP), hours, doctor profile, dentists, gallery, testimonials, enquiries, SMS templates and log, users, JSON backup, audit log.

**Roles**: staff can manage patients, appointments, treatments, billing and payments, and see today's collection, payments today, outstanding balances, recent transactions and each patient's payment history. Revenue totals, analytics, payment-method breakdowns and financial reports are admin-only and are refused by the API for staff. Only admins can change settings, delete records, refund or reverse payments, manage users and download backups.

**Admin password reset**: **Forgot password?** on the admin login emails a single-use link valid for 20 minutes (token stored hashed, rate limited, the response never reveals whether an email exists). Staff passwords are reset by the admin under Users.

## Tests

```bash
npm test
```

Runs the end-to-end API tests (23) against a temporary database: authentication, booking rules and double-booking, patient IDs and duplicates, appointment workflow, follow-ups, billing and payments with refunds, dashboard, notifications, reports, Excel and PDF generation, overdue processing, staff permissions and hours changes.

## Project layout

```
client/                 React website and admin
  src/pages/site/       public pages
  src/pages/admin/      admin modules
  src/components/       shared UI (site and admin)
  src/data/content.js   treatment descriptions and stock photo references
server/
  src/routes/           API routes
  src/services/         IDs, hours, SMS, notifications, PDFs, Excel, storage
  src/db/schema.sql     database schema
  test/                 API tests
scripts/dev.mjs         runs API and website together
```
#   S t a y - S m i l e - D e n t a l - C l i n i c  
 