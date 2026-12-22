-- Stay Smile Dental Care - PostgreSQL schema (idempotent: safe to run on every start)

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('admin','staff')),
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Per-year counters for human-readable IDs. Counters only ever increase, so IDs are never reused.
CREATE TABLE IF NOT EXISTS id_counters (
  name  TEXT NOT NULL,
  year  INT  NOT NULL,
  last  INT  NOT NULL DEFAULT 0,
  PRIMARY KEY (name, year)
);

CREATE TABLE IF NOT EXISTS patients (
  id                      SERIAL PRIMARY KEY,
  patient_code            TEXT NOT NULL UNIQUE,
  full_name               TEXT NOT NULL,
  mobile                  TEXT NOT NULL,
  alt_mobile              TEXT,
  email                   TEXT,
  gender                  TEXT,
  dob                     DATE,
  address                 TEXT,
  registration_date       DATE NOT NULL DEFAULT CURRENT_DATE,
  medical_history         TEXT,
  allergies               TEXT,
  conditions              TEXT,
  emergency_contact_name  TEXT,
  emergency_contact_phone TEXT,
  notes                   TEXT,
  status                  TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  shared_mobile           BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at              TIMESTAMPTZ,
  created_by              INT REFERENCES users(id),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_patients_mobile ON patients (mobile);
CREATE INDEX IF NOT EXISTS idx_patients_name ON patients (lower(full_name));

CREATE TABLE IF NOT EXISTS appointments (
  id                    SERIAL PRIMARY KEY,
  patient_id            INT REFERENCES patients(id) ON DELETE SET NULL,
  patient_name          TEXT NOT NULL,
  mobile                TEXT NOT NULL,
  email                 TEXT,
  appointment_date      DATE NOT NULL,
  appointment_time      TIME NOT NULL,
  doctor_name           TEXT NOT NULL DEFAULT 'Dr. Bandana Kumari',
  treatment             TEXT,
  notes                 TEXT,
  message               TEXT,
  status                TEXT NOT NULL DEFAULT 'pending' CHECK (status IN
                        ('pending','scheduled','confirmed','visited','not_visited','cancelled','rescheduled','follow_up','overdue')),
  source                TEXT NOT NULL DEFAULT 'admin' CHECK (source IN ('website','admin','follow_up')),
  is_follow_up          BOOLEAN NOT NULL DEFAULT FALSE,
  parent_appointment_id INT REFERENCES appointments(id) ON DELETE SET NULL,
  rescheduled_to_id     INT REFERENCES appointments(id) ON DELETE SET NULL,
  status_changed_at     TIMESTAMPTZ,
  created_by            INT REFERENCES users(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_appt_date ON appointments (appointment_date);
CREATE INDEX IF NOT EXISTS idx_appt_patient ON appointments (patient_id);
-- Database-level guard against double-booking the same dentist at the same time.
CREATE UNIQUE INDEX IF NOT EXISTS uq_appt_slot ON appointments (doctor_name, appointment_date, appointment_time)
  WHERE status IN ('pending','scheduled','confirmed','follow_up');

CREATE TABLE IF NOT EXISTS patient_treatments (
  id               SERIAL PRIMARY KEY,
  patient_id       INT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  appointment_id   INT REFERENCES appointments(id) ON DELETE SET NULL,
  treatment_name   TEXT NOT NULL,
  tooth_number     TEXT,
  description      TEXT,
  treatment_date   DATE NOT NULL DEFAULT CURRENT_DATE,
  estimated_cost   NUMERIC(12,2) NOT NULL DEFAULT 0,
  status           TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('planned','in_progress','completed')),
  next_visit_date  DATE,
  follow_up_appointment_id INT REFERENCES appointments(id) ON DELETE SET NULL,
  clinical_notes   TEXT,
  dentist_name     TEXT,
  created_by       INT REFERENCES users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_treat_patient ON patient_treatments (patient_id);

CREATE TABLE IF NOT EXISTS invoices (
  id                 SERIAL PRIMARY KEY,
  invoice_number     TEXT NOT NULL UNIQUE,
  patient_id         INT NOT NULL REFERENCES patients(id),
  invoice_date       DATE NOT NULL DEFAULT CURRENT_DATE,
  dentist_name       TEXT,
  treatment_date     DATE,
  due_date           DATE,
  subtotal           NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_total     NUMERIC(12,2) NOT NULL DEFAULT 0,
  additional_charges NUMERIC(12,2) NOT NULL DEFAULT 0,
  total              NUMERIC(12,2) NOT NULL DEFAULT 0,
  notes              TEXT,
  status             TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid','partial','paid','cancelled')),
  created_by         INT REFERENCES users(id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inv_patient ON invoices (patient_id);

CREATE TABLE IF NOT EXISTS invoice_items (
  id             SERIAL PRIMARY KEY,
  invoice_id     INT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  treatment_name TEXT NOT NULL,
  tooth_number   TEXT,
  description    TEXT,
  treatment_date DATE,
  quantity       NUMERIC(10,2) NOT NULL DEFAULT 1,
  rate           NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount       NUMERIC(12,2) NOT NULL DEFAULT 0,
  amount         NUMERIC(12,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS medications (
  id              SERIAL PRIMARY KEY,
  patient_id      INT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  invoice_id      INT REFERENCES invoices(id) ON DELETE CASCADE,
  treatment_id    INT REFERENCES patient_treatments(id) ON DELETE CASCADE,
  medicine_name   TEXT NOT NULL,
  dosage          TEXT,
  frequency       TEXT,
  duration        TEXT,
  medication_date DATE NOT NULL DEFAULT CURRENT_DATE,
  instructions    TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_med_patient ON medications (patient_id);

CREATE TABLE IF NOT EXISTS payments (
  id              SERIAL PRIMARY KEY,
  transaction_id  TEXT NOT NULL UNIQUE,
  receipt_number  TEXT NOT NULL UNIQUE,
  patient_id      INT NOT NULL REFERENCES patients(id),
  invoice_id      INT REFERENCES invoices(id),
  amount          NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  method          TEXT NOT NULL CHECK (method IN ('cash','upi','debit_card','credit_card','online','bank_transfer','other')),
  status          TEXT NOT NULL DEFAULT 'success' CHECK (status IN ('success','refunded','reversed')),
  paid_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  reference       TEXT,
  notes           TEXT,
  is_advance      BOOLEAN NOT NULL DEFAULT FALSE,
  received_by     INT REFERENCES users(id),
  reversed_by     INT REFERENCES users(id),
  reversed_at     TIMESTAMPTZ,
  reversal_reason TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pay_patient ON payments (patient_id);
CREATE INDEX IF NOT EXISTS idx_pay_invoice ON payments (invoice_id);
CREATE INDEX IF NOT EXISTS idx_pay_paid_at ON payments (paid_at);

CREATE TABLE IF NOT EXISTS notifications (
  id             SERIAL PRIMARY KEY,
  type           TEXT NOT NULL,
  title          TEXT NOT NULL,
  message        TEXT,
  patient_id     INT REFERENCES patients(id) ON DELETE CASCADE,
  appointment_id INT REFERENCES appointments(id) ON DELETE CASCADE,
  priority       TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high')),
  dedupe_key     TEXT UNIQUE,
  is_read        BOOLEAN NOT NULL DEFAULT FALSE,
  read_at        TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notif_unread ON notifications (is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS contact_messages (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  phone      TEXT NOT NULL,
  email      TEXT,
  subject    TEXT,
  message    TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','read','replied')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gallery_images (
  id         SERIAL PRIMARY KEY,
  url        TEXT NOT NULL,
  public_id  TEXT,
  category   TEXT NOT NULL CHECK (category IN ('interior','treatment_rooms','equipment','doctor','other')),
  caption    TEXT,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS testimonials (
  id          SERIAL PRIMARY KEY,
  author_name TEXT NOT NULL,
  rating      INT CHECK (rating BETWEEN 1 AND 5),
  content     TEXT NOT NULL,
  source      TEXT,
  source_url  TEXT,
  review_date DATE,
  verified    BOOLEAN NOT NULL DEFAULT FALSE,
  published   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sms_logs (
  id         SERIAL PRIMARY KEY,
  to_number  TEXT NOT NULL,
  message    TEXT NOT NULL,
  provider   TEXT NOT NULL,
  status     TEXT NOT NULL,
  response   TEXT,
  context    TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id         SERIAL PRIMARY KEY,
  user_id    INT REFERENCES users(id),
  action     TEXT NOT NULL,
  entity     TEXT NOT NULL,
  entity_id  TEXT,
  details    JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- Update 2 (Dec 2026): additive migrations. Every statement is safe to re-run.
-- ============================================================================

-- Patients: age is now entered directly (date of birth is no longer collected, but old values are kept).
ALTER TABLE patients ADD COLUMN IF NOT EXISTS age INT;
UPDATE patients SET age = date_part('year', age(CURRENT_DATE, dob))::int WHERE age IS NULL AND dob IS NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'patients_age_range') THEN
    ALTER TABLE patients ADD CONSTRAINT patients_age_range CHECK (age IS NULL OR (age >= 0 AND age <= 120));
  END IF;
END $$;

-- Users: password reset bookkeeping. Sessions issued before a password change are rejected.
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS password_resets (
  id          SERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,           -- SHA-256 of the token; the token itself is never stored
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  requested_ip TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pwreset_user ON password_resets (user_id);

-- Treatments carry their cost; an invoice line can point at the treatment it bills.
ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS treatment_id INT REFERENCES patient_treatments(id) ON DELETE SET NULL;
-- A treatment can sit on at most one invoice line at a time (cancelling an invoice releases it).
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoice_item_treatment ON invoice_items (treatment_id) WHERE treatment_id IS NOT NULL;

-- Other / additional (laboratory etc.) expenses billed on an invoice. Kept apart from treatment charges.
CREATE TABLE IF NOT EXISTS invoice_expenses (
  id           SERIAL PRIMARY KEY,
  invoice_id   INT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  expense_name TEXT NOT NULL,
  description  TEXT,
  expense_date DATE,
  quantity     NUMERIC(10,2) NOT NULL DEFAULT 1,
  unit_price   NUMERIC(12,2) NOT NULL DEFAULT 0,
  amount       NUMERIC(12,2) NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_inv_exp_invoice ON invoice_expenses (invoice_id);

-- Medicines can be priced when billed.
ALTER TABLE medications ADD COLUMN IF NOT EXISTS quantity NUMERIC(10,2) NOT NULL DEFAULT 1;
ALTER TABLE medications ADD COLUMN IF NOT EXISTS unit_price NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE medications ADD COLUMN IF NOT EXISTS amount NUMERIC(12,2) NOT NULL DEFAULT 0;

-- Invoice totals by category, email status and a client token that stops double submissions.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS expense_total NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS medicine_total NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS emailed_at TIMESTAMPTZ;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS client_ref TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_client_ref ON invoices (client_ref) WHERE client_ref IS NOT NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS client_ref TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_client_ref ON payments (client_ref) WHERE client_ref IS NOT NULL;

-- Every attempt to email an invoice, successful or not.
CREATE TABLE IF NOT EXISTS invoice_emails (
  id         SERIAL PRIMARY KEY,
  invoice_id INT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  to_email   TEXT NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('sent','failed')),
  error      TEXT,
  message_id TEXT,
  sent_by    INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inv_email_invoice ON invoice_emails (invoice_id);

-- Appointment confirmation is no longer part of the workflow: open requests and confirmed bookings become Scheduled.
UPDATE appointments SET status = 'scheduled', updated_at = now() WHERE status IN ('pending','confirmed');

-- Images uploaded from the admin panel when the server cannot keep files on disk (Vercel).
-- On a normal server uploads are saved in server/uploads instead.
CREATE TABLE IF NOT EXISTS media (
  id SERIAL PRIMARY KEY,
  mime_type TEXT NOT NULL,
  data BYTEA NOT NULL,
  size INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- Update 3 (Dec 2026): sessions, invoice-level discounts, Google rating cache. Additive and safe to re-run.
-- ============================================================================

-- One row per sign-in. The JWT carries only this random id (sid); the token itself is never stored.
CREATE TABLE IF NOT EXISTS auth_sessions (
  id               TEXT PRIMARY KEY,                      -- random session id (the JWT "sid" claim)
  user_id          INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role             TEXT NOT NULL CHECK (role IN ('admin','staff')),
  portal           TEXT,                                  -- login page used: admin | staff
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','logged_out','expired','revoked')),
  remember         BOOLEAN NOT NULL DEFAULT FALSE,
  login_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at       TIMESTAMPTZ NOT NULL,
  logout_at        TIMESTAMPTZ,
  end_reason       TEXT,                                  -- logout | website | password_changed | revoked | expired
  ip               TEXT,
  user_agent       TEXT,
  device           TEXT                                   -- short browser / OS summary
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON auth_sessions (user_id, status);
CREATE INDEX IF NOT EXISTS idx_sessions_login ON auth_sessions (login_at DESC);

-- Password reset links now also work for staff; remember which login page asked for it.
ALTER TABLE password_resets ADD COLUMN IF NOT EXISTS portal TEXT;

-- Invoice-level discount: fixed amount or percentage of the grand subtotal.
-- discount_total keeps holding the discount amount, so total = subtotal + expenses + medicines + additional - discount_total
-- stays true for old and new invoices alike.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS discount_type TEXT;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS discount_value NUMERIC(12,2) NOT NULL DEFAULT 0;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invoices_discount_type_chk') THEN
    ALTER TABLE invoices ADD CONSTRAINT invoices_discount_type_chk CHECK (discount_type IS NULL OR discount_type IN ('fixed','percent'));
  END IF;
END $$;

-- ============================================================================
-- Update 4 (Dec 2026): Contact Us enquiries for admin and staff. Additive and safe to re-run; no row is deleted.
-- ============================================================================

-- Enquiry reference shown to the patient (ENQ-YYYY-0001, built from the row id so it is never reused),
-- workflow status New / In Progress / Resolved, who changed it last, and the result of the admin email alert.
ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS enquiry_code TEXT;
ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS status_changed_by INT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS client_ref TEXT;
ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS source_ip_hash TEXT;
ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS notify_status TEXT;
ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS notify_error TEXT;
-- Old statuses (new / read / replied) become New / In Progress / Resolved.
ALTER TABLE contact_messages DROP CONSTRAINT IF EXISTS contact_messages_status_check;
UPDATE contact_messages SET status = 'in_progress' WHERE status = 'read';
UPDATE contact_messages SET status = 'resolved' WHERE status = 'replied';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contact_messages_status_chk') THEN
    ALTER TABLE contact_messages ADD CONSTRAINT contact_messages_status_chk CHECK (status IN ('new','in_progress','resolved'));
  END IF;
END $$;
UPDATE contact_messages
   SET enquiry_code = 'ENQ-' || to_char(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' || lpad(id::text, 4, '0')
 WHERE enquiry_code IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_contact_code ON contact_messages (enquiry_code) WHERE enquiry_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_contact_client_ref ON contact_messages (client_ref) WHERE client_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contact_status ON contact_messages (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contact_phone ON contact_messages (phone, created_at DESC);

-- Replies and follow-up notes on an enquiry: an email sent to the patient, a phone call made, or an internal note.
CREATE TABLE IF NOT EXISTS contact_replies (
  id         SERIAL PRIMARY KEY,
  message_id INT NOT NULL REFERENCES contact_messages(id) ON DELETE CASCADE,
  channel    TEXT NOT NULL CHECK (channel IN ('email','phone','note')),
  body       TEXT NOT NULL,
  to_email   TEXT,
  status     TEXT NOT NULL CHECK (status IN ('sent','failed','logged')),
  error      TEXT,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_contact_replies_msg ON contact_replies (message_id, id);

-- ============================================================================
-- Update 5 (Dec 2026): billing catalog for the Treatment and Other Expenses dropdowns on bills. Additive and safe to re-run.
-- ============================================================================

-- The treatments and other expenses that can be chosen on a bill, with a default description and rate per unit.
-- Admin manages the list (Settings > Billing items); admin and staff pick from it when billing.
-- Items are deactivated rather than deleted, so old invoices keep their names. Names are unique per kind (any case).
CREATE TABLE IF NOT EXISTS billing_catalog (
  id          SERIAL PRIMARY KEY,
  kind        TEXT NOT NULL CHECK (kind IN ('treatment','expense')),
  name        TEXT NOT NULL,
  description TEXT,
  rate        NUMERIC(12,2) CHECK (rate IS NULL OR rate >= 0),
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_by  INT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_billing_catalog_name ON billing_catalog (kind, lower(name));

-- Admin login one-time codes (emailed after a correct password). Only SHA-256 hashes are stored.
CREATE TABLE IF NOT EXISTS login_otps (
  id             SERIAL PRIMARY KEY,
  user_id        INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  challenge_hash TEXT NOT NULL UNIQUE,
  code_hash      TEXT NOT NULL,
  portal         TEXT,
  remember       BOOLEAN NOT NULL DEFAULT FALSE,
  attempts       INT NOT NULL DEFAULT 0,
  expires_at     TIMESTAMPTZ NOT NULL,
  used_at        TIMESTAMPTZ,
  requested_ip   TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_login_otps_user ON login_otps (user_id);
