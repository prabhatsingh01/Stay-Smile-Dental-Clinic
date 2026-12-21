# 🦷 Stay Smile Dental Care — Website & Clinic Management System

A full-stack dental clinic website and clinic management platform.

The application combines a modern, responsive public-facing dental clinic website with a secure Admin and Staff dashboard to manage patients, appointments, treatments, billing, payments, follow-ups, reports, and daily clinic operations.

---

## 📋 Table of Contents

1. [Project Overview](#-project-overview)
2. [Key Features](#-key-features)
3. [Technology Stack](#-technology-stack)
4. [Dependencies Reference](#-dependencies-reference)
5. [Project Structure](#-project-structure)
6. [Database Architecture](#-database-architecture)
7. [Installation and Setup](#-installation-and-setup)
8. [Environment Variables](#-environment-variables)
9. [Email Configuration](#-email-configuration)
10. [SMS Integration](#-sms-integration)
11. [Deployment](#-deployment)
12. [Testing](#-testing)
13. [Security](#-security)
14. [Backup and Data Management](#-backup-and-data-management)
15. [Clinic Information](#-clinic-information)

---

## 🌐 Project Overview

**Stay Smile Dental Care** is designed to digitize and simplify dental clinic operations while providing patients with an accessible platform to explore treatments and book appointments online.

The application consists of three major components:

- **Public Website:** Provides clinic information, treatment details, doctor profiles, testimonials, gallery, contact information, and online appointment booking.
- **Admin Dashboard:** Provides complete clinic management, financial analytics, staff management, reports, settings, and administrative controls.
- **Staff Dashboard:** Provides operational tools for managing patients, appointments, treatments, invoices, payments, and follow-ups.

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

## ✨ Key Features

### 1. Public Dental Clinic Website

- Modern and responsive website design.
- Home, About, Treatments, Doctor Profile, Gallery, Testimonials, and Contact pages.
- Dedicated pages for dental treatments.
- Online appointment booking with live slot availability.
- Clinic location and contact information.
- Click-to-call functionality.
- Optional WhatsApp integration.
- SEO metadata and structured data.
- Mobile-friendly interface.
- Floating mobile call button and scroll-to-top functionality.

### 2. Appointment Management

- Online and manually created appointments.
- Real-time appointment slot availability.
- Day, week, and month calendar views.
- Appointment scheduling, rescheduling, and cancellation.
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
- Automated appointment notifications.
- Database-level protection against double booking.
- SMS acknowledgement after booking.

### 3. Patient Management

- Register and manage patient records.
- Automatically generated permanent patient IDs.
- Patient ID format: `SSDC-YYYY-0001`.
- Mandatory age field.
- Indian mobile number format validation.
- Duplicate mobile number detection.
- Support for shared family mobile numbers.
- Complete patient profiles and treatment history.
- Patient record PDF generation.
- Excel export functionality.

### 4. Treatment Management

- Record treatments using Patient ID.
- Automatically retrieve patient information.
- Treatment descriptions and clinical notes.
- Dentist and tooth information.
- Treatment cost and status tracking.
- Medicine records with pricing.
- Next-visit date management.
- Automatic follow-up scheduling.
- Track whether a treatment has already been billed.

### 5. Billing and Invoice Management

- Generate invoices using Patient ID.
- Automatically retrieve eligible unbilled treatments.
- Prevent duplicate billing of treatments.
- Add manual billing items.
- Separate other expenses and laboratory charges.
- Add medication charges.
- Apply discounts and additional charges.
- Support advance and partial payments.
- Generate A4 PDF invoices and receipts.
- Print invoices and receipts.
- Email invoices with PDF attachments.
- Maintain invoice email delivery history.
- Automatically calculate invoice totals on the server.

### 6. Payment Management

- Record patient payments.
- Support cash, UPI, card, and online payment methods.
- Maintain payment transaction history.
- Track outstanding balances.
- Generate printable outstanding payment statements.
- Payment analytics for administrators.
- Excel export of payment records.
- Refund and payment reversal management.
- Maintain an audit trail for financial operations.

### 7. Notifications and Communication

- Appointment-related SMS notifications.
- Booking acknowledgement and reminder messages.
- Invoice delivery through email.
- Admin password recovery through email.
- Notification history with read/unread status.
- Automated notification processing.
- SMS delivery attempt logs.
- Support for Fast2SMS, MSG91, Twilio, and log-only mode.

### 8. Admin and Staff Management

**Admin permissions**

- Complete access to clinic operations.
- Manage patients, appointments, treatments, and billing.
- Access payment and revenue analytics.
- Generate financial reports.
- Manage staff and user accounts.
- Configure clinic settings.
- Manage email and SMS integrations.
- Access backups and audit logs.
- Manage refunds and payment reversals.

**Staff permissions**

- Manage patient records.
- Manage appointments and follow-ups.
- Manage treatments.
- Generate invoices and receipts.
- Record patient payments.
- View today's collection and outstanding balances.
- Access individual patient payment history.

Financial analytics, restricted administrative operations, and sensitive settings are protected by backend role-based authorization.

---

## 🛠️ Technology Stack

The following technologies are used in the actual project.

| Layer | Technology |
|---|---|
| Frontend | React 19 |
| Build Tool | Vite 8 |
| Routing | React Router 7 |
| Styling | Tailwind CSS 3 |
| Charts | Recharts 3 |
| Icons | Lucide React |
| SEO | React Helmet Async |
| Backend | Node.js |
| API Framework | Express 5 |
| Database | PostgreSQL |
| Development Database | PGlite |
| Authentication | JWT |
| Password Security | bcryptjs |
| Request Validation | Zod |
| Email Service | Nodemailer |
| PDF Generation | PDFKit |
| Excel Export | ExcelJS |
| File Uploads | Multer |
| Image Hosting | Cloudinary (Optional) |
| Security | Helmet, CORS, Express Rate Limit |
| Logging | Morgan |
| Scheduled Tasks | node-cron |
| Deployment | Vercel |

---

## 📦 Dependencies Reference

### Frontend Dependencies

Located in `client/package.json`.

| Package | Version | Purpose |
|---|---|---|
| `react` | `^19.3.1` | Frontend UI library |
| `react-dom` | `^19.3.1` | React DOM rendering |
| `react-router-dom` | `^7.18.8` | Client-side routing |
| `react-helmet-async` | `^3.2.0` | SEO metadata management |
| `lucide-react` | `^1.94.0` | Icon library |
| `recharts` | `^3.11.3` | Charts and data visualization |

### Frontend Development Dependencies

| Package | Version | Purpose |
|---|---|---|
| `vite` | `^8.4.3` | Development server and build tool |
| `@vitejs/plugin-react` | `^6.3.1` | React integration with Vite |
| `tailwindcss` | `^3.4.19` | Utility-first CSS framework |
| `postcss` | `^8.5.35` | CSS processing |
| `autoprefixer` | `^10.7.1` | CSS vendor prefixing |
| `oxlint` | `^1.97.0` | Code linting |
| `@types/react` | `^19.3.3` | React type definitions |
| `@types/react-dom` | `^19.3.0` | React DOM type definitions |

### Backend Dependencies

Located in `server/package.json`.

| Package | Version | Purpose |
|---|---|---|
| `express` | `^5.3.0` | Backend REST API framework |
| `pg` | `^8.23.1` | PostgreSQL database connectivity |
| `@electric-sql/pglite` | `^0.6.3` | Embedded PostgreSQL-compatible database |
| `bcryptjs` | `^3.0.3` | Password hashing |
| `jsonwebtoken` | `^9.0.3` | JWT authentication |
| `cookie-parser` | `^1.4.7` | HTTP cookie handling |
| `cors` | `^2.8.6` | Cross-origin resource sharing |
| `dotenv` | `^18.0.10` | Environment variable management |
| `zod` | `^4.6.7` | Request and data validation |
| `helmet` | `^9.0.0` | HTTP security headers |
| `express-rate-limit` | `^8.7.6` | API rate limiting |
| `compression` | `^1.8.2` | Response compression |
| `morgan` | `^1.12.1` | HTTP request logging |
| `multer` | `^2.5.0` | File uploads |
| `cloudinary` | `^2.12.0` | Optional cloud image storage |
| `exceljs` | `^4.4.0` | Excel report generation |
| `pdfkit` | `^0.21.0` | PDF generation |
| `nodemailer` | `^7.0.13` | Email delivery |
| `node-cron` | `^4.6.0` | Scheduled background tasks |

### Backend Development Dependencies

Located in `server/package.json`.

| Package | Version | Purpose |
|---|---|---|
| `smtp-server` | `^3.22.0` | SMTP testing during development |

**Note:** The package versions above are taken from the repository's package manifests. Use `npm install` to install the dependencies declared by the project.

---

## 📁 Project Structure

```text
Stay-Smile-Dental-Clinic/
│
├── client/                         # React + Vite Frontend
│   ├── public/                     # Static assets
│   ├── scripts/                    # Build and prerender scripts
│   ├── src/
│   │   ├── components/             # Shared UI components
│   │   ├── data/                   # Website content and data
│   │   └── pages/
│   │       ├── site/               # Public website pages
│   │       └── admin/              # Admin dashboard modules
│   ├── package.json
│   └── vite.config.js
│
├── server/                         # Node.js + Express Backend
│   ├── src/
│   │   ├── db/
│   │   │   └── schema.sql          # Database schema
│   │   ├── routes/                 # API routes
│   │   ├── services/               # Business logic and services
│   │   └── server.js               # Backend entry point
│   ├── test/                       # Backend tests
│   ├── uploads/                    # Uploaded files
│   ├── package.json
│   └── .env.example
│
├── scripts/
│   └── dev.mjs                     # Runs frontend and backend together
│
├── DEPLOY-VERCEL.md                # Vercel deployment guide
├── package.json                    # Root scripts
├── README.md
└── .gitignore
```

---

## 🗄️ Database Architecture

The application uses **PostgreSQL** for persistent production data storage.

During local development, if `DATABASE_URL` is not configured, the application automatically uses **PGlite**, an embedded PostgreSQL-compatible database.

### Supported Database Providers

- Local PostgreSQL
- Neon
- Supabase
- Render PostgreSQL
- AWS RDS

### PostgreSQL Setup

**Step 1: Create a database**

```sql
CREATE DATABASE staysmile;
```

**Step 2: Configure the database URL**

Add the following to `server/.env`:

```env
DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/staysmile
```

For hosted PostgreSQL providers, use the connection string supplied by the provider. Add `?sslmode=require` when required.

**Step 3: Database Schema**

The database schema is maintained in:

```text
server/src/db/schema.sql
```

Tables, indexes, and default settings are initialized automatically when the server starts.

The schema is designed to be safe to run repeatedly.

**Important:** The project does not use Prisma or Sequelize migrations. When changing database structure, update `schema.sql` and the corresponding backend database logic.

---

## ⚙️ Installation and Setup

### Prerequisites

Install the following before running the project:

- Node.js 20 or newer
- npm
- Git
- PostgreSQL (only if using a persistent PostgreSQL database locally)

### 1. Clone the Repository

```bash
git clone https://github.com/prabhatsingh01/Stay-Smile-Dental-Clinic.git
```

### 2. Open the Project Directory

```bash
cd Stay-Smile-Dental-Clinic
```

### 3. Install All Dependencies

Run this command from the root directory:

```bash
npm run install:all
```

This installs dependencies for both the frontend and backend.

### 4. Configure Environment Variables

Create the backend environment file.

**Windows PowerShell:**

```powershell
copy server\.env.example server\.env
```

**macOS/Linux:**

```bash
cp server/.env.example server/.env
```

Open `server/.env` and configure the required environment variables.

### 5. Start the Development Server

Run the following command from the root directory:

```bash
npm run dev
```

The development script starts the frontend and backend together.

### 6. Access the Application

| Service | Local URL |
|---|---|
| Public Website | http://localhost:5173 |
| Admin Login | http://localhost:5173/admin/login |
| Staff Login | http://localhost:5173/staff/login |
| Backend API | http://localhost:5000 |

### First Admin Account

When the users table is empty, the application creates the initial administrator using:

- `ADMIN_NAME`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`

If these values are not configured in development, the application generates initial credentials and writes them to `server/.env`. Check the server startup logs for the first admin account details.

Change the initial password after signing in.

Additional admin and staff accounts can be managed through **Backup & Settings → Users**.

---

## 🔐 Environment Variables

Configure the following variables in `server/.env`.

| Variable | Purpose |
|---|---|
| `NODE_ENV` | Application environment |
| `PORT` | Backend port (default: 5000) |
| `CLIENT_ORIGIN` | Frontend URL used for CORS |
| `CLINIC_TIMEZONE` | Clinic timezone (default: `Asia/Kolkata`) |
| `APP_URL` | Application URL used in password-reset links |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Secret key for JWT authentication |
| `JWT_EXPIRES` | Authentication session expiration |
| `ADMIN_NAME` | Initial administrator name |
| `ADMIN_EMAIL` | Initial administrator email |
| `ADMIN_PASSWORD` | Initial administrator password |
| `SETTINGS_ENCRYPTION_KEY` | Encryption key for SMTP credentials |
| `SMTP_HOST` | SMTP server hostname |
| `SMTP_PORT` | SMTP server port |
| `SMTP_SECURE` | SMTP secure connection setting |
| `SMTP_USER` | SMTP username |
| `SMTP_PASS` | SMTP password or Gmail App Password |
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

### Security Notes

- Never upload `.env` files to GitHub.
- Never expose database credentials or JWT secrets.
- Do not expose SMTP passwords or SMS API keys.
- Configure production secrets through your hosting provider's environment variable settings.
- Use a strong, randomly generated JWT secret.

Generate a JWT secret using:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

---

## 📧 Email Configuration

The application supports SMTP email delivery for:

- Patient invoice emails with PDF attachments.
- Admin password recovery links.
- SMTP connection verification and test emails.

### Gmail SMTP Setup

1. Open the clinic's Google account.
2. Enable 2-Step Verification.
3. Generate an App Password.
4. Log in to the Admin Dashboard.
5. Navigate to **Backup & Settings → Email (SMTP)**.
6. Enter the Gmail address and App Password.
7. Save the configuration.
8. Verify the connection.
9. Send a test email.

SMTP passwords are encrypted on the server and are not sent back to the browser.

Invoice email delivery attempts are recorded in the invoice history.

---

## 📱 SMS Integration

The application supports the following SMS providers:

| Provider | Integration |
|---|---|
| Fast2SMS | Supported |
| MSG91 | Supported |
| Twilio | Supported |
| Log-only | Development mode |

SMS functionality includes:

- Booking acknowledgement.
- Appointment confirmation.
- Appointment rescheduling.
- Appointment cancellation.
- Appointment reminders.

### SMS Configuration

Navigate to:

**Admin Dashboard → Backup & Settings → SMS**

Configure the provider credentials and required message templates.

For commercial SMS delivery in India, register the required DLT entity, sender ID, and approved message templates with the relevant telecom provider.

Use log-only mode during development if SMS credentials are unavailable.

SMS failures do not block appointment bookings.

---

## 🚀 Deployment

The project supports deployment using **GitHub and Vercel**.

Detailed deployment instructions are available in:

`DEPLOY-VERCEL.md`

### Production Deployment Checklist

Before deploying:

1. Push the latest project changes to GitHub.
2. Connect the repository to Vercel.
3. Configure a hosted PostgreSQL database.
4. Add the production `DATABASE_URL`.
5. Configure a strong `JWT_SECRET`.
6. Set `NODE_ENV=production`.
7. Configure `CLIENT_ORIGIN` and `APP_URL`.
8. Add SMTP credentials if email delivery is required.
9. Add SMS credentials if SMS delivery is required.
10. Configure all required environment variables in Vercel.
11. Deploy the application.
12. Test authentication, database connectivity, booking, invoices, and notifications.

### Build Commands

Build the frontend:

```bash
npm run build
```

Start the backend:

```bash
npm start
```

### Production Environment

The backend requires:

- A valid PostgreSQL connection.
- A strong JWT secret.
- Production environment configuration.

The application uses secure session cookies in production.

**File Storage Note:** Vercel serverless storage is not persistent in the usual filesystem sense. This project stores uploaded files in the database on Vercel. Cloudinary is also available as an optional image storage integration.

---

## 🧪 Testing

Run the automated backend test suite:

```bash
npm test
```

The test suite covers 23 end-to-end API tests, including:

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
- Clinic hours changes.

---

## 🔒 Security

Security features implemented in the application include:

- JWT-based authentication.
- HTTP-only authentication cookies.
- Password hashing using bcryptjs.
- Backend role-based access control.
- Request validation using Zod.
- API rate limiting.
- Secure HTTP headers using Helmet.
- CORS configuration.
- Protected administrative operations.
- Encrypted SMTP credential storage.
- Single-use admin password recovery tokens.
- Rate-limited password recovery requests.

### Admin Password Recovery

The admin login page provides a **Forgot Password?** option.

- A password recovery link is sent through email.
- The link is single-use.
- The link expires after 20 minutes.
- Recovery tokens are stored in hashed form.
- The response does not reveal whether an email address exists.

Staff passwords can be reset by an administrator through the Users section.

---

## 💾 Backup and Data Management

The application provides:

- Admin-accessible JSON database backups.
- Audit logs for administrative activities.
- PostgreSQL backup support.
- Patient record PDF exports.
- Patient and payment Excel exports.
- Uploaded image and document management.

### PostgreSQL Backup

Use the following command to create a database backup:

```bash
pg_dump "$DATABASE_URL" -Fc -f staysmile-backup.dump
```

For production databases, maintain regular backups and verify that restoration works.

---

## 📍 Clinic Information

**Stay Smile Dental Care – Dr. Bandana Kumari**

Mayur Vihar Phase III, Delhi, India.

- Website: https://clinic.staysmiledentalcare.com/
- Live Application: https://stay-smile-dental-clinic-5ll6.vercel.app/
- GitHub Repository: https://github.com/prabhatsingh01/Stay-Smile-Dental-Clinic

---

## 👨‍💻 Development

This project is developed to support the digital operations of Stay Smile Dental Care by bringing together a public dental clinic website and an internal clinic management platform.

The application focuses on improving patient record management, appointment scheduling, billing operations, payment tracking, and clinic communication.

Contributions, improvements, and feature suggestions are welcome.

---

## 📄 License

The backend package currently declares the ISC license. Confirm the intended licensing terms for the complete project before redistributing or reusing the repository.
