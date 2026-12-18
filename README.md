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
#   S t a y - S m i l e - D e n t a l - C l i n i c 
 
 


# 🦷 Stay Smile Dental Care – Website & Clinic Management System

A full-stack dental clinic website and clinic management system developed for **Stay Smile Dental Care – Dr. Bandana Kumari**, located in Mayur Vihar Phase III, Delhi.

The application combines a modern public-facing dental clinic website with a secure Admin and Staff dashboard for managing patients, appointments, treatments, billing, payments, follow-ups, reports, and clinic operations.

---

## 🌐 Project Overview

**Stay Smile Dental Care** is designed to simplify dental clinic operations while providing patients with an easy way to explore dental services and book appointments online.

### Main Modules

- Public Dental Clinic Website
- Admin Dashboard
- Staff Dashboard
- Patient Management
- Appointment Management
- Treatment Management
- Billing and Invoice Generation
- Payment Management
- Follow-up and Reminder System
- Reports and Excel Export
- Email and SMS Notifications
- Backup and Audit Management

---

## ✨ Features

### 1. Public Website

- Modern, responsive dental clinic website.
- Home, About, Treatments, Doctor Profile, Gallery, Testimonials, and Contact pages.
- Dedicated pages for dental treatments.
- Online appointment booking with available time slots.
- Clinic contact information and location.
- Click-to-call functionality.
- Optional WhatsApp integration.
- SEO metadata and structured data.
- Mobile-friendly design.

### 2. Admin Dashboard

- Complete clinic management dashboard.
- Overview of patients and appointments.
- Today's and upcoming appointments.
- Patient activity and follow-up tracking.
- Today's collection and outstanding balance.
- Complete payment analytics and financial reports.
- Manage staff and admin accounts.
- Manage clinic settings and configurations.

### 3. Patient Management

- Register and manage patient records.
- Automatically generated unique Patient IDs.
- Patient ID format: `SSDC-YYYY-0001`.
- Mandatory age field.
- Indian mobile number validation.
- Duplicate mobile number detection.
- Patient medical and treatment history.
- Patient record PDF generation.
- Excel export.

### 4. Appointment Management

- Online and manually created appointments.
- Live appointment slot availability.
- Day, week, and month calendar views.
- Reschedule and cancel appointments.
- Appointment status management:
  - Scheduled
  - Visited
  - Not Visited
  - Cancelled
  - Rescheduled
- Follow-up tracking:
  - Upcoming
  - Due Today
  - Overdue
  - Completed
- Automated appointment reminders and notifications.
- Database-level protection against double booking.

### 5. Treatment Management

- Record treatments against Patient IDs.
- Automatically load patient information.
- Treatment and clinical notes.
- Dentist and tooth information.
- Treatment cost and status.
- Medication details and pricing.
- Next-visit date and follow-up scheduling.
- Track whether a treatment has been billed.

### 6. Billing and Invoice Management

- Generate invoices using Patient IDs.
- Automatically fetch eligible unbilled treatments.
- Prevent duplicate billing of treatments.
- Add manual billing items.
- Separate additional expenses and laboratory charges.
- Add medication charges.
- Apply discounts and additional charges.
- Support advance and partial payments.
- Generate printable PDF invoices and receipts.
- Email invoices with PDF attachments.
- Maintain invoice email history.

### 7. Payment Management

- Record patient payments.
- Track cash, UPI, card, and online payment methods.
- View payment transaction history.
- Track outstanding balances.
- Generate outstanding payment statements.
- Payment analytics and financial reports for Admin users.
- Excel export for payment records.
- Refund and payment reversal management with audit history.

### 8. Notifications and Communication

- Appointment-related SMS notifications.
- Booking acknowledgement and reminder messages.
- Email invoices to registered patient email addresses.
- Admin password reset through email.
- Notification history with read/unread status.
- SMS delivery attempt logs.
- Support for Fast2SMS, MSG91, Twilio, and log-only mode.

### 9. Staff and Admin Permissions

The application provides role-based access control.

**Admin**
- Full access to clinic operations.
- Complete financial analytics.
- Payment and revenue reports.
- Staff and user management.
- Clinic settings and backups.
- Refunds and payment reversals.

**Staff**
- Manage patients.
- Manage appointments.
- Manage treatments.
- Create invoices and receipts.
- Record patient payments.
- View today's collection and outstanding balances.
- Access patient payment history.

Financial analytics and restricted administrative operations are protected by backend permissions.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite |
| Routing | React Router 7 |
| Styling | Tailwind CSS 3 |
| Charts | Recharts |
| Icons | Lucide React |
| Backend | Node.js, Express 5 |
| Database | PostgreSQL |
| Development Database | PGlite |
| Authentication | JSON Web Token (JWT) |
| Password Security | bcryptjs |
| Validation | Zod |
| Email | Nodemailer |
| PDF Generation | PDFKit |
| Excel Export | ExcelJS |
| File Uploads | Multer |
| Image Hosting | Cloudinary (optional) |
| Security | Helmet, CORS, Express Rate Limit |
| Logging | Morgan |
| Scheduled Tasks | node-cron |
| Deployment | Vercel |

---

## 📦 Dependencies

The following packages are used in the project.

### Frontend Dependencies

Located in `client/package.json`.

| Package | Purpose |
|---|---|
| `react` | Frontend UI development |
| `react-dom` | React rendering |
| `react-router-dom` | Client-side routing |
| `react-helmet-async` | SEO metadata management |
| `lucide-react` | Icon library |
| `recharts` | Charts and data visualization |

### Frontend Development Dependencies

| Package | Purpose |
|---|---|
| `vite` | Frontend development server and build tool |
| `@vitejs/plugin-react` | React integration with Vite |
| `tailwindcss` | Utility-first CSS framework |
| `postcss` | CSS processing |
| `autoprefixer` | CSS vendor prefixing |
| `oxlint` | Code linting |
| `@types/react` | React type definitions |
| `@types/react-dom` | React DOM type definitions |

### Backend Dependencies

Located in `server/package.json`.

| Package | Purpose |
|---|---|
| `express` | Backend API framework |
| `pg` | PostgreSQL database connection |
| `@electric-sql/pglite` | Embedded PostgreSQL-compatible development database |
| `bcryptjs` | Password hashing |
| `jsonwebtoken` | JWT authentication |
| `cookie-parser` | Cookie handling |
| `cors` | Cross-origin resource sharing |
| `dotenv` | Environment variable management |
| `zod` | Data validation |
| `helmet` | HTTP security headers |
| `express-rate-limit` | API rate limiting |
| `compression` | Response compression |
| `morgan` | HTTP request logging |
| `multer` | File uploads |
| `cloudinary` | Optional cloud image storage |
| `exceljs` | Excel file generation and export |
| `pdfkit` | PDF generation |
| `nodemailer` | Email delivery |
| `node-cron` | Scheduled background tasks |

### Backend Development Dependencies

| Package | Purpose |
|---|---|
| `smtp-server` | SMTP testing during development |

---

## ⚙️ Installation and Setup

### Prerequisites

Install the following before running the project:

- Node.js 20 or newer
- npm
- Git
- PostgreSQL (for persistent PostgreSQL database usage)

### 1. Clone the Repository

```bash
git clone https://github.com/prabhatsingh01/Stay-Smile-Dental-Clinic.git
```

### 2. Open the Project

```bash
cd Stay-Smile-Dental-Clinic
```

### 3. Install All Dependencies

```bash
npm run install:all
```

This installs dependencies for both the frontend and backend.

### 4. Configure Environment Variables

Create the backend environment file:

**Windows:**
```bash
copy server\.env.example server\.env
```

**macOS/Linux:**
```bash
cp server/.env.example server/.env
```

Open `server/.env` and configure the required values.

### 5. Start the Development Server

From the project root:

```bash
npm run dev
```

The application will run at:

| Service | URL |
|---|---|
| Public Website | http://localhost:5173 |
| Admin Login | http://localhost:5173/admin/login |
| Staff Login | http://localhost:5173/staff/login |
| Backend API | http://localhost:5000 |

---

## 🗄️ Database Configuration

The project uses PostgreSQL for persistent data storage.

During development, if `DATABASE_URL` is empty, the application automatically uses PGlite as an embedded PostgreSQL-compatible database.

### PostgreSQL Setup

Create a PostgreSQL database:

```sql
CREATE DATABASE staysmile;
```

Configure the connection string in `server/.env`:

```env
DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/staysmile
```

For hosted PostgreSQL providers such as Neon, Supabase, Render, or AWS RDS, use the connection string provided by your database provider. Add `?sslmode=require` when required by the provider.

### Database Schema

The database schema is maintained in:

```text
server/src/db/schema.sql
```

Tables, indexes, and default settings are initialized automatically when the server starts. The schema is designed to be safe to run repeatedly.

**Note:** This project does not use Prisma or Sequelize migrations. When changing the database structure, review and update `server/src/db/schema.sql` and the corresponding backend database logic.

---

## 🔐 Environment Variables

Configure these variables in `server/.env`.

| Variable | Purpose |
|---|---|
| `NODE_ENV` | Application environment |
| `PORT` | Backend server port |
| `CLIENT_ORIGIN` | Frontend URL for CORS |
| `CLINIC_TIMEZONE` | Clinic timezone (default: `Asia/Kolkata`) |
| `APP_URL` | Application URL used in password-reset links |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Secret key for authentication |
| `JWT_EXPIRES` | JWT session expiration |
| `ADMIN_NAME` | Initial admin name |
| `ADMIN_EMAIL` | Initial admin email |
| `ADMIN_PASSWORD` | Initial admin password |
| `SETTINGS_ENCRYPTION_KEY` | Encryption key for stored SMTP credentials |
| `SMTP_HOST` | SMTP server hostname |
| `SMTP_PORT` | SMTP server port |
| `SMTP_SECURE` | SMTP secure connection setting |
| `SMTP_USER` | SMTP username |
| `SMTP_PASS` | SMTP password or app password |
| `SMTP_FROM_EMAIL` | Sender email address |
| `SMTP_FROM_NAME` | Sender display name |
| `CLOUDINARY_URL` | Optional Cloudinary connection URL |
| `SMS_PROVIDER` | SMS provider: `log`, `fast2sms`, `msg91`, or `twilio` |
| `FAST2SMS_API_KEY` | Fast2SMS API key |
| `MSG91_AUTH_KEY` | MSG91 authentication key |
| `MSG91_SENDER_ID` | MSG91 sender ID |
| `MSG91_TEMPLATE_ID` | MSG91 template ID |
| `TWILIO_ACCOUNT_SID` | Twilio account SID |
| `TWILIO_AUTH_TOKEN` | Twilio authentication token |
| `TWILIO_FROM` | Twilio sender number |

**Security:** Never upload `.env` files, database passwords, JWT secrets, SMTP passwords, or SMS API keys to GitHub.

For production, configure environment variables in your hosting provider's project settings.

---

## 📧 Email Configuration

The system supports SMTP email delivery for:

- Invoice emails with PDF attachments.
- Admin password reset links.
- Email verification and testing.

Gmail can be configured using a Google App Password.

1. Enable 2-Step Verification on the Google account.
2. Generate an App Password.
3. Open the Admin Dashboard.
4. Navigate to **Backup & Settings → Email (SMTP)**.
5. Enter the SMTP details and save.
6. Verify the connection and send a test email.

---

## 📱 SMS Configuration

The application supports:

- Fast2SMS
- MSG91
- Twilio
- Log-only development mode

For Indian commercial SMS, configure the required DLT entity, sender ID, and approved message templates with the relevant telecom provider.

SMS can be configured under:

**Admin Dashboard → Backup & Settings → SMS**

Use log-only mode during development if SMS credentials are not configured.

---

## 🚀 Production Deployment

The project supports deployment using GitHub and Vercel.

For detailed deployment instructions, refer to:

**[DEPLOY-VERCEL.md](DEPLOY-VERCEL.md)**

Before production deployment:

- Configure a hosted PostgreSQL database.
- Set `DATABASE_URL`.
- Configure a strong `JWT_SECRET`.
- Set `NODE_ENV=production`.
- Configure `CLIENT_ORIGIN` and `APP_URL`.
- Configure SMTP credentials if email delivery is required.
- Configure SMS credentials if SMS delivery is required.
- Add all environment variables to Vercel.
- Redeploy after changing production environment variables.

### Build the Frontend

```bash
npm run build
```

### Start the Backend

```bash
npm start
```

For a traditional Node.js server, the application serves the built frontend and backend API from the production server.

---

## 🧪 Testing

Run the automated backend tests:

```bash
npm test
```

The test suite covers key application functionality, including:

- Authentication and authorization.
- Appointment booking rules.
- Double-booking prevention.
- Patient ID generation.
- Duplicate patient validation.
- Appointment workflows.
- Follow-up management.
- Billing and payments.
- Refunds and reversals.
- Dashboard data.
- Notifications.
- Reports and exports.
- PDF and Excel generation.
- Staff permissions.

---

## 📁 Project Structure

```text
Stay-Smile-Dental-Clinic/
│
├── client/
│   ├── public/
│   ├── scripts/
│   ├── src/
│   │   ├── components/
│   │   ├── data/
│   │   └── pages/
│   │       ├── site/
│   │       └── admin/
│   ├── package.json
│   └── vite.config.js
│
├── server/
│   ├── src/
│   │   ├── db/
│   │   │   └── schema.sql
│   │   ├── routes/
│   │   ├── services/
│   │   └── server.js
│   ├── test/
│   ├── uploads/
│   ├── package.json
│   └── .env.example
│
├── scripts/
│   └── dev.mjs
│
├── DEPLOY-VERCEL.md
├── package.json
├── README.md
└── .gitignore
```

---

## 🔒 Security

Security features include:

- JWT-based authentication.
- HTTP-only authentication cookies.
- Password hashing using bcryptjs.
- Backend role-based access control.
- Request validation using Zod.
- Rate limiting.
- Secure HTTP headers using Helmet.
- Protected admin operations.
- Encrypted SMTP password storage.
- Secure, single-use admin password reset tokens.

---

## 💾 Backup and Data Management

- Admin-accessible JSON database backup.
- Audit log for important administrative actions.
- PostgreSQL backup support.
- Patient and financial record exports.
- Uploaded image and document management.

For PostgreSQL backups, use:

```bash
pg_dump "$DATABASE_URL" -Fc -f staysmile-backup.dump
```

---

## 📍 Clinic Information

**Stay Smile Dental Care – Dr. Bandana Kumari**

Mayur Vihar Phase III, Delhi, India.

Website: [Stay Smile Dental Care](https://clinic.staysmiledentalcare.com/)

GitHub Repository: [Stay-Smile-Dental-Clinic](https://github.com/prabhatsingh01/Stay-Smile-Dental-Clinic)

---

## 👨‍💻 Development

This project is developed to support the digital operations of Stay Smile Dental Care, bringing the public clinic website and internal clinic management workflows together in one application.

Contributions, improvements, and feature suggestions are welcome.

---

## 📄 License

The backend package currently declares the ISC license. Please confirm the intended licensing terms for the complete project before redistributing or reusing the repository.
